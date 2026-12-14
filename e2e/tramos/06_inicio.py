"""Tramo 6 · Inicio: métricas reales del portal conviviendo con datos de ejemplo.

    py -3.12 e2e/tramos/06_inicio.py

Las búsquedas, visitas y opiniones se generan por los endpoints públicos. La base puede tener las de otras corridas: lo que
se ve se compara siempre con lo que devuelve la API para el mismo período, y lo propio se lleva a los primeros 5 puestos.
"""
import json
import re
import urllib.request
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, quote, urlencode, urlparse

from playwright.sync_api import Locator, Page, expect

from comun import (
    ADMIN_ORGANISMO, ARGENTINA, BACKEND, ORGANISMO_SILICON, ORGANISMO_VICE, ROL_AGENT, SUPERADMIN, Api, Corrida, adoptar,
    contenido, crear_ficha, crear_plantilla, crear_usuario, ir, login_ui, plano,
)

FICHAS = "/api/organism-procedure-location"
ANALITICA = "/api/analytics"
RUTA = "/dashboard/home"
LIMITE = 5

TRAMITES, BUSQUEDAS, SATISFACCION = "Trámites más consultados", "Búsquedas frecuentes", "Satisfacción por trámite"
METRICAS = {TRAMITES: "top-procedures", BUSQUEDAS: "frequent-searches", SATISFACCION: "satisfaction"}
DE_EJEMPLO = ["Cola de revisión", "¿Cómo está el contenido?", "Consultas del portal", "Trámites por organismo",
              "Búsquedas sin resultados", "Actividad reciente"]


# ── El portal, sin sesión ────────────────────────────────────────────────────────────────────────────
def buscar_en_portal(texto: str, veces: int = 1) -> None:
    for _ in range(veces):
        with urllib.request.urlopen(f"{BACKEND}/api/procedure/search?text={quote(texto)}", timeout=30) as res:
            assert res.status == 200


def visitar(slug: str, veces: int) -> None:
    for _ in range(veces):
        assert Api._pedir("GET", f"/api/procedure/{slug}", None, None)[0] == 200


def opinar(slug: str, util: bool) -> None:
    estado, res = Api._pedir("POST", f"/api/procedure/{slug}/feedback", {"useful": util, "comment": None}, None)
    assert estado == 200, f"{estado} {res}"


# ── Lo que tiene que verse ───────────────────────────────────────────────────────────────────────────
def comienzo() -> datetime:
    """Hoy y los 29 días anteriores, en el reloj del servidor (UTC)."""
    hoy = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    return hoy - timedelta(days=29)


def medir(api: Api, titulo: str, limite: int = LIMITE, **filtros) -> list[dict]:
    consulta = urlencode({"from": comienzo().strftime("%Y-%m-%d"), "limit": limite, **filtros})
    return api.ok("GET", f"{ANALITICA}/{METRICAS[titulo]}?{consulta}")


def numero(valor: float) -> str:
    """Como es-AR: hasta un decimal, coma decimal y punto de miles."""
    texto = f"{valor:,.1f}".removesuffix(".0")
    return texto.translate(str.maketrans(",.", ".,"))


def contar(cantidad: int, singular: str, plural: str) -> str:
    return f"{numero(cantidad)} {singular if cantidad == 1 else plural}"


def fila_esperada(titulo: str, dato: dict) -> list[str]:
    if titulo == BUSQUEDAS:
        termino = dato["searchTerm"]
        return [f"«{termino}»" if termino.strip() else "Solo espacios en blanco", contar(dato["searches"], "búsqueda", "búsquedas")]
    if titulo == TRAMITES:
        return [dato["title"], contar(dato["views"], "consulta", "consultas"), dato["organismName"]]
    utiles, total = contar(dato["usefulResponses"], "útil", "útiles"), contar(dato["totalResponses"], "opinión", "opiniones")
    return [dato["title"], f"{numero(dato['usefulResponses'] * 100 / dato['totalResponses'])} % útil",
            f"{dato['organismName']} · {utiles} de {total}"]


# ── La pantalla ──────────────────────────────────────────────────────────────────────────────────────
def panel(p: Page, titulo: str) -> Locator:
    return contenido(p).locator("app-dashboard-panel").filter(has=p.get_by_role("heading", name=titulo, exact=True, level=3))


def comparar(p: Page, titulo: str, datos: list[dict]) -> None:
    """Las filas del panel son exactamente las de la API, en el mismo orden."""
    filas = panel(p, titulo).locator(".analitica-panel__fila")
    expect(filas).to_have_count(len(datos))
    for fila, dato in zip(filas.all(), datos):
        partes = fila.locator(".analitica-panel__titulo, .analitica-panel__valor, .analitica-panel__detalle")
        visto = [plano(t) for t in partes.all_text_contents()]
        assert visto == [plano(t) for t in fila_esperada(titulo, dato)], (visto, dato)


@contextmanager
def pedidos_de_metricas(p: Page):
    """Las métricas que se piden adentro del bloque: (nombre, parámetros), en orden."""
    vistos: list[tuple[str, dict[str, str]]] = []

    def anotar(pedido) -> None:
        url = urlparse(pedido.url)
        if url.path.startswith(f"{ANALITICA}/"):
            vistos.append((url.path.rsplit("/", 1)[1], {c: v[0] for c, v in parse_qs(url.query).items()}))

    p.on("request", anotar)
    yield vistos
    p.remove_listener("request", anotar)


def esperar_metricas(p: Page) -> None:
    for titulo in METRICAS:
        expect(panel(p, titulo).locator(".analitica-panel__periodo, [role=alert]")).to_be_visible()


def entrar(p: Page) -> dict[str, dict[str, str]]:
    """Recarga el Inicio y devuelve los parámetros con los que pidió cada métrica, ya respondidas."""
    with pedidos_de_metricas(p) as vistos:
        ir(p, RUTA)
        esperar_metricas(p)
    assert len(vistos) == len(METRICAS), f"cada métrica se pide una vez: {vistos}"
    return dict(vistos)


def responder(datos: list[dict]):
    cuerpo = json.dumps({"code": 2013, "details": None, "data": datos})
    return lambda ruta: ruta.fulfill(status=200, content_type="application/json", body=cuerpo)


def foco_en(p: Page, donde: Locator) -> None:
    """El foco está ahí y sigue ahí después de redibujar."""
    expect(donde).to_be_focused()
    p.wait_for_timeout(500)
    expect(donde).to_be_focused()


def sin_dialogo_global(p: Page) -> None:
    """Espera un tiempo acotado: el diálogo global se abre después de que la pantalla ya mostró lo suyo."""
    p.wait_for_timeout(800)
    assert p.locator("mat-dialog-container").count() == 0, "se abrió el diálogo global"


def publicar(sa: Api, titulo: str, slug: str, organismo: str) -> dict:
    plantilla = crear_plantilla(sa, titulo, slug)
    localidad = sa.ok("GET", "/api/location")[0]
    ficha = crear_ficha(sa, adoptar(sa, plantilla["id"], organismo)["id"], localidad["id"], f"{slug}-ficha")
    sa.ok("POST", f"{FICHAS}/{ficha['id']}/submit-review")
    sa.ok("POST", f"{FICHAS}/{ficha['id']}/publish")
    return {**ficha, "plantilla": plantilla["id"]}


def casos(c: Corrida, sa: Api) -> None:
    s = c.id
    ao = Api(ADMIN_ORGANISMO)
    ajeno = publicar(sa, f"Obtener la credencial {s}", f"in-{s}-vice", ORGANISMO_VICE)
    propio = publicar(sa, f"Renovar la matrícula {s}", f"in-{s}-silicon", ORGANISMO_SILICON)

    def al_podio(titulo: str, campo: str) -> int:
        """Cuántos hacen falta para quedar entre los primeros 5 sin empatar."""
        datos = medir(sa, titulo)
        return datos[-1][campo] + 1 if len(datos) == LIMITE else 1

    termino = f"carnét & más {s}"
    buscadas = al_podio(BUSQUEDAS, "searches") + 1
    buscar_en_portal(termino, buscadas)
    opiniones = al_podio(SATISFACCION, "totalResponses") + 2
    for i in range(opiniones):
        opinar(ajeno["slug"], i > 0)
    for util in (True, False, False):
        opinar(propio["slug"], util)

    def satisfaccion_de(ficha: dict, **filtros) -> dict:
        return next(d for d in medir(sa, SATISFACCION, 100, **filtros) if d["procedureId"] == ficha["plantilla"])

    p = c.pagina(SUPERADMIN)
    esperar_metricas(p)  # el login ya cae en el Inicio: que sus pedidos no se mezclen con los que se miden

    with c.caso("IN-01", "Cada panel muestra lo mismo que la API para el período que dice, y SUPERADMIN los ve de todos los organismos"):
        pedidos = entrar(p)
        desde = comienzo()
        for titulo, metrica in METRICAS.items():
            assert pedidos[metrica] == {"from": desde.strftime("%Y-%m-%d"), "limit": str(LIMITE)}, pedidos
            comparar(p, titulo, medir(sa, titulo))
            periodo = desde.astimezone(ARGENTINA).strftime("Desde el %d/%m/%Y a las %H:%M hasta ahora")
            expect(panel(p, titulo)).to_contain_text(f"{periodo} · Todos los organismos")
        # Control: lo generado en esta corrida está a la vista.
        expect(panel(p, BUSQUEDAS)).to_contain_text(f"«{termino}»")
        expect(panel(p, SATISFACCION)).to_contain_text(f"Obtener la credencial {s}")

    with c.caso("IN-02", "Una búsqueda nueva en el portal suma una"):
        fila = panel(p, BUSQUEDAS).locator(".analitica-panel__fila").filter(has_text=termino)
        expect(fila.locator(".analitica-panel__valor")).to_have_text(contar(buscadas, "búsqueda", "búsquedas"))
        buscar_en_portal(termino)
        entrar(p)
        expect(fila.locator(".analitica-panel__valor")).to_have_text(contar(buscadas + 1, "búsqueda", "búsquedas"))
        comparar(p, BUSQUEDAS, medir(sa, BUSQUEDAS))

    with c.caso("IN-03", "Una opinión nueva cambia el porcentaje y el total; aprobarla o rechazarla, no"):
        fila = panel(p, SATISFACCION).locator(".analitica-panel__fila").filter(has_text=f"Obtener la credencial {s}")
        antes = plano(fila.text_content())
        opinar(ajeno["slug"], False)
        dato = satisfaccion_de(ajeno)
        assert (dato["totalResponses"], dato["notUsefulResponses"]) == (opiniones + 1, 2), dato
        entrar(p)
        comparar(p, SATISFACCION, medir(sa, SATISFACCION))
        despues = plano(fila.text_content())
        assert despues != antes and f"{opiniones - 1} útiles de {opiniones + 1} opiniones" in despues, (antes, despues)
        # Lo que dice el panel: cuenta también las pendientes (todas lo eran) y las rechazadas.
        expect(panel(p, SATISFACCION)).to_contain_text("Cuenta también las pendientes de moderar y las rechazadas")
        pendientes = sa.ok("GET", f"/api/procedure-feedback?status=PENDING&otlId={ajeno['id']}")
        assert len(pendientes) == opiniones + 1, len(pendientes)
        sa.ok("POST", f"/api/procedure-feedback/{pendientes[0]['id']}/reject")
        sa.ok("POST", f"/api/procedure-feedback/{pendientes[1]['id']}/moderate")
        assert satisfaccion_de(ajeno) == dato, "la moderación pasó a influir: hay que corregir la explicación del panel"

    with c.caso("IN-04", "LIMITACIÓN DEL BACKEND: abrir un trámite en el portal no suma consultas, y el panel no afirma que nadie consultó"):
        visitar(ajeno["slug"], 3)
        assert medir(sa, TRAMITES, 100) == [], "el backend ya registra consultas: actualizar el vacío del panel y este caso"
        entrar(p)
        expect(panel(p, TRAMITES)).to_contain_text("No hay consultas registradas")
        expect(panel(p, TRAMITES)).to_contain_text("Puede que el portal todavía no las esté registrando")

    with c.caso("IN-05", "Con consultas (respuesta simulada, por la limitación anterior) las muestra con su organismo y su unidad"):
        simuladas = [
            {"procedureId": "a", "title": "Renovar la licencia", "organismId": ORGANISMO_VICE, "organismName": "Vicegobernación", "views": 12345},
            {"procedureId": "a", "title": "Renovar la licencia", "organismId": ORGANISMO_SILICON, "organismName": "Silicon Misiones", "views": 1},
        ]
        p.route(f"**{ANALITICA}/top-procedures?*", responder(simuladas))
        entrar(p)
        comparar(p, TRAMITES, simuladas)
        expect(panel(p, TRAMITES)).to_contain_text("12.345 consultas")
        anchos = [b.bounding_box()["width"] for b in panel(p, TRAMITES).locator(".analitica-panel__relleno").all()]
        assert anchos[0] > 200 and anchos[1] < 2, anchos
        p.unroute(f"**{ANALITICA}/top-procedures?*")

    with c.caso("IN-06", "Los paneles de ejemplo están rotulados uno por uno y los reales no"):
        entrar(p)
        for titulo in DE_EJEMPLO:
            rotulo = panel(p, titulo).locator(".example-data-pill")
            expect(rotulo).to_be_visible()
            expect(rotulo).to_have_text(re.compile("Datos de ejemplo"))
        for titulo in METRICAS:
            expect(panel(p, titulo)).to_be_visible()
            assert panel(p, titulo).locator(".example-data-pill").count() == 0, f"{titulo} dice que es de ejemplo"
        total = contenido(p).locator("app-dashboard-panel").count()
        assert total == len(DE_EJEMPLO) + len(METRICAS), f"hay {total} paneles: alguno no está clasificado"

    for i, (titulo, metrica) in enumerate(METRICAS.items()):
        with c.caso(f"IN-07{'abc'[i]}", f"Si falla «{titulo}», los otros dos siguen, y Reintentar lo recupera sin perder el foco"):
            patron = f"**{ANALITICA}/{metrica}?*"
            p.route(patron, lambda r: r.fulfill(status=500, content_type="application/json", body='{"code": 5000, "message": "texto interno"}'))
            entrar(p)
            error = panel(p, titulo).get_by_role("alert")
            expect(error).to_contain_text("No pudimos cargar este panel")
            expect(error).not_to_contain_text("texto interno")
            for otro in METRICAS:
                if otro != titulo:
                    comparar(p, otro, medir(sa, otro))
                    assert panel(p, otro).get_by_role("alert").count() == 0, f"también falló {otro}"
            expect(panel(p, "Búsquedas sin resultados")).to_be_visible()
            sin_dialogo_global(p)
            # Sigue fallando: se puede volver a intentar.
            cuerpo = panel(p, titulo).locator(".analitica-panel")
            with p.expect_response(lambda r: f"{ANALITICA}/{metrica}" in r.url):
                error.get_by_role("button", name="Reintentar").click()
            expect(error).to_be_visible()
            foco_en(p, cuerpo)
            p.unroute(patron)
            with pedidos_de_metricas(p) as repetidos:
                error.get_by_role("button", name="Reintentar").press("Enter")
                expect(panel(p, titulo).locator(".analitica-panel__periodo")).to_be_visible()
                comparar(p, titulo, medir(sa, titulo))
                foco_en(p, cuerpo)
            assert [m for m, _ in repetidos] == [metrica], f"reintentar uno volvió a pedir otros: {repetidos}"

    with c.caso("IN-08", "Sin datos, cada panel tiene su propio vacío, que no es un error"):
        # No se puede vaciar la base de otras corridas: se simula la respuesta sin datos.
        p.route(f"**{ANALITICA}/**", responder([]))
        entrar(p)
        for titulo, vacio in ((TRAMITES, "No hay consultas registradas"), (BUSQUEDAS, "No hay búsquedas en este período"),
                              (SATISFACCION, "No hay opiniones en este período")):
            expect(panel(p, titulo)).to_contain_text(vacio)
            assert panel(p, titulo).get_by_role("button").count() == 0
        p.unroute(f"**{ANALITICA}/**")

    q = c.pagina(ADMIN_ORGANISMO)
    esperar_metricas(q)  # el login ya cae en el Inicio: que sus pedidos no se mezclen con los que se miden

    with c.caso("IN-09", "ADMIN_ORGANIZATION pide las métricas de su organismo y solo ve trámites propios"):
        pedidos = entrar(q)
        organismo = ao.ok("GET", "/api/auth/me")["organismName"]
        for titulo, metrica in METRICAS.items():
            assert pedidos[metrica].get("organismId") == ORGANISMO_SILICON, pedidos
            comparar(q, titulo, medir(ao, titulo, organismId=ORGANISMO_SILICON))
            expect(panel(q, titulo).locator(".analitica-panel__periodo")).to_contain_text(f"· {organismo}")
        expect(panel(q, SATISFACCION).locator(".analitica-panel__fila").first).to_contain_text(organismo)
        ajenos = panel(q, SATISFACCION).locator(".analitica-panel__fila").filter(has_text=f"Obtener la credencial {s}")
        assert ajenos.count() == 0, "muestra un trámite de otro organismo"  # control positivo: IN-01, con SUPERADMIN

    with c.caso("IN-10", "LIMITACIÓN DEL BACKEND: ninguna búsqueda queda asociada a un organismo, y el panel lo dice"):
        assert medir(sa, BUSQUEDAS, 100) != []
        for organismo_id in (ORGANISMO_SILICON, ORGANISMO_VICE):
            assert medir(sa, BUSQUEDAS, 100, organismId=organismo_id) == [], "el backend ya las asocia: actualizar el vacío y este caso"
        expect(panel(q, BUSQUEDAS)).to_contain_text("No hay búsquedas asociadas a tu organismo")

    with c.caso("IN-11", "FALLA DEL BACKEND: ADMIN_ORGANIZATION lee por API lo de otro organismo; si llegara a la pantalla, no se muestra como propio"):
        # El filtro del front no protege nada. Si este caso falla porque la API ya lo impide, es una buena noticia.
        leidas = medir(ao, SATISFACCION, 100, organismId=ORGANISMO_VICE)
        assert any(d["procedureId"] == ajeno["plantilla"] for d in leidas), "el backend ya acota por organismo: actualizar este caso"
        assert {d["organismId"] for d in medir(ao, SATISFACCION, 100)} >= {ORGANISMO_SILICON, ORGANISMO_VICE}, "ídem, sin organismId"
        mezcla = [satisfaccion_de(ajeno), satisfaccion_de(propio)]
        q.route(f"**{ANALITICA}/satisfaction?*", responder(mezcla))
        entrar(q)
        comparar(q, SATISFACCION, mezcla[1:])
        q.unroute(f"**{ANALITICA}/satisfaction?*")

    with c.caso("IN-12", "Un rol sin VIEW_ANALYTICS no ve los paneles ni dispara los pedidos"):
        email = f"in-{s}@example.com"
        crear_usuario(sa, email, ROL_AGENT, ORGANISMO_SILICON, "Inicio")
        agente = Api(email)
        for metrica in METRICAS.values():
            assert agente.pedir("GET", f"{ANALITICA}/{metrica}")[0] == 403
        r = c.pagina(None)
        pedidos_agente: list[str] = []
        r.on("request", lambda x: pedidos_agente.append(urlparse(x.url).path))
        login_ui(r, email)
        # Control: el Inicio ya se dibujó (lo suyo, de ejemplo) y el registro de pedidos funciona.
        expect(panel(r, "Pendientes de completar").locator(".example-data-pill")).to_be_visible()
        assert "/api/auth/login" in pedidos_agente, pedidos_agente
        r.wait_for_timeout(1000)
        assert not [x for x in pedidos_agente if x.startswith(ANALITICA)], pedidos_agente
        for titulo in METRICAS:
            assert panel(r, titulo).count() == 0, f"ve {titulo}"
        sin_dialogo_global(r)

    with c.caso("IN-14", "Si al entrar falla /api/auth/me no se sabe de qué organismo es la cuenta: no pide las métricas de todos, lo dice y ofrece salir"):
        t = c.pagina(None)
        me_caido: list[str] = []

        def caer(ruta) -> None:
            me_caido.append(ruta.request.url)
            ruta.fulfill(status=500, content_type="application/json", body='{"code": 5000}')

        t.route("**/api/auth/me", caer)
        with pedidos_de_metricas(t) as pedidos_sin_alcance:
            login_ui(t, ADMIN_ORGANISMO)
            aviso = contenido(t).get_by_role("alert")
            expect(aviso).to_contain_text("No pudimos confirmar a qué organismo pertenece tu cuenta")
            expect(panel(t, "Trámites por organismo")).to_be_visible()
            sin_dialogo_global(t)
        assert me_caido and pedidos_sin_alcance == [], (me_caido, pedidos_sin_alcance)
        for titulo in METRICAS:
            assert panel(t, titulo).count() == 0, f"muestra {titulo}"
        # La salida funciona: al volver a entrar, ya con respuesta, pide lo de su organismo.
        t.unroute("**/api/auth/me")
        aviso.get_by_role("button", name="Cerrar sesión").click()
        t.wait_for_url("**/auth/login")
        with pedidos_de_metricas(t) as pedidos_con_alcance:
            login_ui(t, ADMIN_ORGANISMO)
            esperar_metricas(t)
        assert len(pedidos_con_alcance) == 3 and all(q.get("organismId") == ORGANISMO_SILICON for _, q in pedidos_con_alcance), pedidos_con_alcance

    with c.caso("IN-13", "En un teléfono entra todo, también un texto buscado largo y sin espacios"):
        largas = [{"searchTerm": "x" * 200, "searches": 1234567}]
        p.route(f"**{ANALITICA}/frequent-searches?*", responder(largas))
        for ancho in (390, 360, 320):
            p.set_viewport_size({"width": ancho, "height": 900})
            entrar(p)
            comparar(p, BUSQUEDAS, largas)
            entra_todo(p, ancho)
        p.unroute(f"**{ANALITICA}/frequent-searches?*")


def entra_todo(p: Page, ancho: int) -> None:
    caja = panel(p, BUSQUEDAS).bounding_box()
    for pieza in ("titulo", "valor"):
        pos = panel(p, BUSQUEDAS).locator(f".analitica-panel__{pieza}").bounding_box()
        assert pos["x"] >= caja["x"] and pos["x"] + pos["width"] <= caja["x"] + caja["width"], (ancho, pieza, pos, caja)
    for titulo in DE_EJEMPLO:
        rotulo, marco = panel(p, titulo).locator(".example-data-pill").bounding_box(), panel(p, titulo).bounding_box()
        assert rotulo["x"] + rotulo["width"] <= marco["x"] + marco["width"], f"a {ancho}px el rótulo de {titulo} queda cortado"
    # Un desborde chico se come el margen derecho sin llegar a scrollear.
    assert caja["x"] + caja["width"] <= ancho - caja["x"] + 1, f"a {ancho}px el panel invade el margen derecho: {caja}"
    # Scrollea el contenido del layout, no el documento: lo que se desborda solo se nota ahí.
    scroll = p.locator(".admin-layout__content").evaluate("e => [getComputedStyle(e).overflowX, e.scrollWidth, e.clientWidth]")
    assert scroll[0] == "auto", f"ya no es el contenedor que scrollea: {scroll}"
    assert scroll[1] <= scroll[2], f"a {ancho}px la pantalla se ensancha: {scroll[1]} > {scroll[2]}"


def moderar_lo_propio(c: Corrida, sa: Api) -> None:
    """Deja la bandeja de Feedback como estaba: las opiniones de esta corrida no quedan pendientes."""
    for ficha in sa.ok("GET", FICHAS):
        if ficha["slug"].startswith(f"in-{c.id}-"):
            for opinion in sa.ok("GET", f"/api/procedure-feedback?status=PENDING&otlId={ficha['id']}"):
                sa.ok("POST", f"/api/procedure-feedback/{opinion['id']}/reject")


def main() -> None:
    with Corrida("06_inicio") as c:
        sa = Api(SUPERADMIN)
        try:
            casos(c, sa)
        finally:
            moderar_lo_propio(c, sa)
    c.terminar()


if __name__ == "__main__":
    main()
