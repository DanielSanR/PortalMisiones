"""Tramo 5 · Feedback ciudadano real: bandeja de moderación, filtros, choques entre moderadores y acceso.

    py -3.12 e2e/tramos/05_feedback.py

Las opiniones se envían por el endpoint público, sobre una ficha que publica la corrida. La base puede tener otras: lo
que se ve se compara siempre con lo que devuelve la API en ese momento, y lo propio se busca por el sufijo de la corrida.
"""
import json
import re
from urllib.parse import parse_qs, urlencode, urlparse

from playwright.sync_api import Locator, Page, expect

from comun import (
    ADMIN_BACKOFFICE, ADMIN_ORGANISMO, ORGANISMO_SILICON, ORGANISMO_VICE, SUPERADMIN, Api, Corrida, adoptar, confirmar, contenido,
    crear_ficha, crear_plantilla, dialogo, elegir_opcion, hora_local, ir, plano,
)

FICHAS = "/api/organism-procedure-location"
FEEDBACK = "/api/procedure-feedback"
RUTA = "/dashboard/feedback"


def opinar(slug: str, util: bool, comentario: str | None) -> None:
    """Como la ciudadanía: sin sesión."""
    estado, res = Api._pedir("POST", f"/api/procedure/{slug}/feedback", {"useful": util, "comment": comentario}, None)
    assert estado == 200, f"{estado} {res}"


def opiniones(api: Api, estado: str = "PENDING", **filtros) -> list[dict]:
    return api.ok("GET", f"{FEEDBACK}?{urlencode({'status': estado, **filtros})}")


def estado_de(api: Api, opinion: dict) -> str:
    """El estado guardado: la opinión tiene que estar en una bandeja y solo en una."""
    en = [e for e in ("PENDING", "APPROVED", "REJECTED") if any(o["id"] == opinion["id"] for o in opiniones(api, e, otlId=opinion["otlId"]))]
    assert len(en) == 1, en
    return en[0]


def filas(p: Page) -> Locator:
    return contenido(p).locator("tbody tr.mat-mdc-row")


def fila(p: Page, texto: str) -> Locator:
    return filas(p).filter(has_text=texto)


def contador(p: Page, total: int) -> None:
    expect(p.locator(".list-toolbar__count")).to_have_text("1 opinión" if total == 1 else f"{total} opiniones")


def comparar(p: Page, esperadas: list[dict]) -> None:
    """Contador y primera página (valoración, comentario y fecha, en orden) son los de la API."""
    contador(p, len(esperadas))
    expect(filas(p)).to_have_count(min(len(esperadas), 10))
    for vista, o in zip(filas(p).all(), esperadas):
        expect(vista.locator(".pill")).to_have_text(re.compile(r"^\s*Útil\s*$" if o["useful"] else r"^\s*No útil\s*$"))
        expect(vista).to_contain_text(plano(o["comment"]) or "Sin comentario")
        expect(vista).to_contain_text(hora_local(o["submittedAt"]))


def consulta(p: Page, accion) -> dict[str, str]:
    """Parámetros del listado que dispara la acción, una vez respondido."""
    with p.expect_response(lambda r: f"{FEEDBACK}?" in r.url) as respuesta:
        accion()
    assert respuesta.value.status == 200, respuesta.value.text()
    return {clave: valor[0] for clave, valor in parse_qs(urlparse(respuesta.value.url).query).items()}


def bandeja(p: Page, nombre: str) -> dict[str, str]:
    return consulta(p, lambda: p.get_by_role("radio", name=nombre, exact=True).click())


def buscar(p: Page, texto: str, cantidad: int) -> None:
    p.locator(".list-search__input").fill(texto)
    contador(p, cantidad)


def foco_en(p: Page, donde: Locator) -> None:
    """El foco está ahí y sigue ahí después de redibujar."""
    expect(donde).to_be_focused()
    p.wait_for_timeout(500)
    expect(donde).to_be_focused()


def ancho_de_tabla(p: Page) -> tuple[int, int]:
    """(contenido, visible) del contenedor que scrollea: lo que se desborda queda adentro, la página no se entera."""
    return tuple(contenido(p).locator(".shared-table__wrapper").evaluate("e => [e.scrollWidth, e.clientWidth]"))


def sin_dialogo_global(p: Page, abiertos: int = 0) -> None:
    """Espera un tiempo acotado: el diálogo global se abre después de que la pantalla ya mostró lo suyo."""
    p.wait_for_timeout(800)
    assert p.locator("mat-dialog-container").count() == abiertos, "se abrió el diálogo global"


def casos(c: Corrida, sa: Api) -> None:
    s = c.id
    ao, ab = Api(ADMIN_ORGANISMO), Api(ADMIN_BACKOFFICE)
    titulo = f"Obtener el carnet {s}"
    plantilla = crear_plantilla(sa, titulo, f"fb-{s}")
    localidad = ao.ok("GET", "/api/location")[0]
    ficha = crear_ficha(ao, adoptar(ao, plantilla["id"], ORGANISMO_SILICON)["id"], localidad["id"], f"fb-{s}-ficha")
    ao.ok("POST", f"{FICHAS}/{ficha['id']}/submit-review")
    sa.ok("POST", f"{FICHAS}/{ficha['id']}/publish")
    organismo = sa.ok("GET", f"/api/organism/{ORGANISMO_SILICON}")["name"]

    textos = {
        "aprobar": f"Muy claro {s}",
        "rechazar": f"No sirve {s}",
        "html": f"<img src=x onerror=\"window.__inyectado=1\"><b>negrita</b> {s}",
        "largo": f"Renglón uno {s}\nRenglón dos\n\n" + "Fui tres veces a la delegación y nadie me supo decir. " * 20 + "x" * 300 + " FINAL",
        "choque": f"Choque {s}",
        "inexistente": f"Fantasma{s}{'z' * 150}",
        "perdida": f"Respuesta perdida {s}",
        "cancelada": f"Cancelada en vuelo {s}",
        "ab": f"Para backoffice {s}",
    }
    for clave, texto in textos.items():
        opinar(ficha["slug"], clave not in ("rechazar", "largo"), texto)
    opinar(ficha["slug"], True, None)
    propias = opiniones(sa, otlId=ficha["id"])
    assert len(propias) == 10, propias
    por = {clave: next(o for o in propias if o["comment"] == texto) for clave, texto in textos.items()}

    p = c.pagina(SUPERADMIN)

    with c.caso("FB-01", "Una opinión enviada en el portal aparece pendiente con valoración, comentario, trámite, organismo, localidad y hora"):
        enviado = consulta(p, lambda: p.locator(".admin-layout__nav-item", has_text="Feedback").click())
        assert enviado == {"status": "PENDING"}, enviado
        comparar(p, opiniones(sa))
        expect(p.locator(".form-aviso")).to_have_count(0)  # ni datos de ejemplo ni nombres que falten
        buscar(p, s, 10)
        vista = fila(p, textos["rechazar"])
        for dato in ("No útil", titulo, organismo, localidad["name"], hora_local(por["rechazar"]["submittedAt"])):
            expect(vista).to_contain_text(dato)
        expect(filas(p).last).to_contain_text("Sin comentario")

    with c.caso("FB-02", "Cancelar no cambia nada y devuelve el foco al botón"):
        boton = fila(p, textos["aprobar"]).get_by_role("button", name="Aprobar")
        boton.click()
        expect(dialogo(p)).to_contain_text("¿Aprobar la opinión?")
        dialogo(p).get_by_role("button", name="Cancelar", exact=True).click()
        expect(p.locator("mat-dialog-container")).to_have_count(0)
        foco_en(p, boton)
        assert estado_de(sa, por["aprobar"]) == "PENDING"

    with c.caso("FB-03", "Aprobar la saca de pendientes, queda aprobada en la API y el foco pasa a la fila que sigue"):
        expect(filas(p).first).to_contain_text(textos["aprobar"])
        boton.click()
        texto = confirmar(p, "Sí, aprobar")
        assert f"«{textos['aprobar']}» ({titulo}, {hora_local(por['aprobar']['submittedAt'])}) pasa de «Pendientes» a «Aprobadas»" in texto and "no la publica" in texto, texto
        expect(p.get_by_text("Opinión aprobada", exact=True)).to_be_visible()
        expect(fila(p, textos["aprobar"])).to_have_count(0)
        contador(p, 9)
        foco_en(p, filas(p).first.get_by_role("button", name="Aprobar"))
        assert estado_de(sa, por["aprobar"]) == "APPROVED"
        # Lo que promete la confirmación: el portal no muestra opiniones.
        estado, publica = Api._pedir("GET", f"/api/procedure/{ficha['slug']}", None, None)
        assert estado == 200 and textos["aprobar"] not in json.dumps(publica, ensure_ascii=False), publica

    with c.caso("FB-04", "Rechazar, desde el menú, la pasa a rechazadas"):
        vista = fila(p, textos["rechazar"])
        vista.locator(".row-action--icon").click()
        p.locator("[mat-menu-item]", has_text="Rechazar").click()
        texto = confirmar(p, "Sí, rechazar")
        assert "pasa de «Pendientes» a «Rechazadas»" in texto and "No se borra" in texto, texto
        expect(p.get_by_text("Opinión rechazada", exact=True)).to_be_visible()
        expect(vista).to_have_count(0)
        foco_en(p, filas(p).first.get_by_role("button", name="Aprobar"))
        assert estado_de(sa, por["rechazar"]) == "REJECTED"

    with c.caso("FB-05", "Cada bandeja trae lo mismo que la API, y la moderada dice cuándo"):
        p.locator(".active-filters__limpiar").click()
        foco_en(p, p.locator(".list-search__input"))
        for nombre, estado, clave in (("Aprobadas", "APPROVED", "aprobar"), ("Rechazadas", "REJECTED", "rechazar")):
            enviado = bandeja(p, nombre)
            assert enviado == {"status": estado}, enviado
            comparar(p, opiniones(sa, estado))
            foco_en(p, p.get_by_role("radio", name=nombre, exact=True))
            buscar(p, s, 1)
            guardada = next(o for o in opiniones(sa, estado) if o["id"] == por[clave]["id"])
            expect(filas(p)).to_contain_text(f"Moderada {hora_local(guardada['reviewedAt'])}")
            buscar(p, "", len(opiniones(sa, estado)))

    with c.caso("FB-06", "Una rechazada se puede aprobar, pero no volver a pendiente"):
        buscar(p, s, 1)
        expect(filas(p).get_by_role("button", name="Rechazar")).to_have_count(0)
        filas(p).get_by_role("button", name="Aprobar").click()
        assert "pasa de «Rechazadas» a «Aprobadas»" in confirmar(p, "Sí, aprobar")
        expect(contenido(p).locator(".state-panel")).to_contain_text("Sin resultados")
        foco_en(p, p.locator(".list-search__input"))  # no quedan filas
        assert estado_de(sa, por["rechazar"]) == "APPROVED"

    with c.caso("FB-07", "El filtro por organismo lo resuelve el servidor, y quitarlo lo deshace"):
        contenido(p).get_by_role("button", name="Limpiar filtros").click()
        bandeja(p, "Pendientes")
        otro = sa.ok("GET", f"/api/organism/{ORGANISMO_VICE}")["name"]
        for organismo_id, nombre in ((ORGANISMO_SILICON, organismo), (ORGANISMO_VICE, otro)):
            enviado = consulta(p, lambda: elegir_opcion(p, "feedlist-organismo", nombre))
            assert enviado == {"status": "PENDING", "organismId": organismo_id}, enviado
            esperadas = opiniones(sa, organismId=organismo_id)
            if esperadas:
                comparar(p, esperadas)
            else:
                expect(contenido(p).locator(".state-panel")).to_contain_text("Sin resultados")
                contador(p, 0)
            foco_en(p, p.locator("#feedlist-organismo"))
        assert len(opiniones(sa, organismId=ORGANISMO_SILICON)) != len(opiniones(sa, organismId=ORGANISMO_VICE)), "el filtro no distingue"
        enviado = consulta(p, lambda: p.locator(".active-filters__quitar").click())
        assert enviado == {"status": "PENDING"}, enviado
        comparar(p, opiniones(sa))
        foco_en(p, p.locator("#feedlist-organismo"))

    with c.caso("FB-08", "La valoración filtra sobre todas las traídas"):
        elegir_opcion(p, "feedlist-valoracion", "No útil")
        comparar(p, [o for o in opiniones(sa) if not o["useful"]])
        p.locator(".active-filters__quitar").click()
        comparar(p, opiniones(sa))
        foco_en(p, p.locator("#feedlist-valoracion"))

    with c.caso("FB-09", "Un comentario con HTML se ve literal y no se ejecuta"):
        buscar(p, f"negrita</b> {s}", 1)
        celda = filas(p).locator(".feedlist-comentario__texto")
        expect(celda).to_have_text(textos["html"])
        assert celda.locator("*").count() == 0, celda.inner_html()
        filas(p).get_by_role("button", name="Aprobar").click()
        resaltado = dialogo(p).locator(".form-dialog__texto b")  # el `<b>` es del diálogo: adentro, solo texto
        expect(resaltado).to_have_text(f"«{textos['html']}»")
        assert resaltado.locator("*").count() == 0 and dialogo(p).locator("img").count() == 0, "el diálogo interpretó el HTML"
        p.keyboard.press("Escape")
        expect(p.locator("mat-dialog-container")).to_have_count(0)
        p.wait_for_timeout(500)
        assert p.evaluate("window.__inyectado") is None, "se ejecutó"

    with c.caso("FB-10", "Uno largo, con renglones y sin espacios se recorta, se puede leer entero y no ensancha la pantalla"):
        buscar(p, f"uno {s}", 1)
        celda = filas(p).locator(".feedlist-comentario__texto")
        recortado = celda.bounding_box()["height"]
        for ancho in (1440, 390):
            p.set_viewport_size({"width": ancho, "height": 900})
            alternar = filas(p).get_by_role("button", name="Ver comentario completo")
            alternar.click()
            expect(filas(p).get_by_role("button", name="Ver menos")).to_be_focused()
            caja = celda.evaluate("e => [e.scrollHeight - e.clientHeight, e.scrollWidth - e.clientWidth]")
            assert max(caja) <= 1, f"a {ancho}px sigue recortado: {caja}"
            assert celda.bounding_box()["height"] > recortado * 3, "no se expandió"
            # La celda recorta lo que sobra sin agrandar la tabla: el texto tiene que terminar adentro de ella.
            sobra = celda.evaluate("e => e.getBoundingClientRect().right - e.closest('td').getBoundingClientRect().right")
            assert sobra <= 0, f"a {ancho}px el comentario se sale {sobra}px de su celda"
            # En mobile la tabla compartida tiene un ancho mínimo propio (600px) y scrollea: el comentario no la agranda más.
            ocupa, visible = ancho_de_tabla(p)
            assert ocupa <= max(visible, 600 if ancho == 390 else 0), f"a {ancho}px el comentario ensancha la tabla: {ocupa} > {visible}"
            if ancho == 390:
                expect(filas(p).locator(".feedlist-comentario .cell-name__meta")).to_contain_text(f"No útil · {titulo}")
            filas(p).get_by_role("button", name="Ver menos").click()
            expect(alternar).to_be_visible()
        p.set_viewport_size({"width": 1440, "height": 900})
        buscar(p, "", len(opiniones(sa)))

    with c.caso("FB-11", "Si ya la moderó otra persona lo dice, no pisa su decisión y la saca de la lista"):
        buscar(p, s, 8)
        ab.ok("POST", f"{FEEDBACK}/{por['choque']['id']}/reject")
        vista = fila(p, textos["choque"])
        posicion = [textos["choque"] in t for t in filas(p).all_inner_texts()].index(True)
        vista.get_by_role("button", name="Aprobar").click()
        dialogo(p).get_by_role("button", name="Sí, aprobar", exact=True).click()
        expect(dialogo(p).locator(".form-dialog__error")).to_contain_text("Esta opinión ya estaba moderada")
        sin_dialogo_global(p, abiertos=1)
        assert estado_de(sa, por["choque"]) == "REJECTED", "pisó la decisión"
        expect(vista).to_have_count(1)
        dialogo(p).get_by_role("button", name="Cancelar", exact=True).click()
        expect(vista).to_have_count(0)
        contador(p, 7)
        foco_en(p, filas(p).nth(posicion).locator("button").first)

    with c.caso("FB-12", "Un 404 al moderar tiene texto propio, sin el del backend ni el diálogo global"):
        # La API no borra opiniones: se simula su respuesta real a un id inexistente.
        falla = {"code": 4073, "message": "texto interno", "details": "texto interno", "data": None}
        p.route(f"**{FEEDBACK}/*/reject", lambda r: r.fulfill(status=404, content_type="application/json", body=json.dumps(falla)))
        vista = fila(p, textos["inexistente"])
        vista.locator(".row-action--icon").click()
        p.locator("[mat-menu-item]", has_text="Rechazar").click()
        # La cita (un comentario sin un solo espacio) entra entera en el diálogo.
        sobra = dialogo(p).locator(".form-dialog__texto").evaluate("e => e.scrollWidth - e.clientWidth")
        assert sobra <= 0, f"la cita se sale {sobra}px del diálogo"
        dialogo(p).get_by_role("button", name="Sí, rechazar", exact=True).click()
        error = dialogo(p).locator(".form-dialog__error")
        expect(error).to_contain_text("Esta opinión ya no existe")
        expect(error).not_to_contain_text("texto interno")
        sin_dialogo_global(p, abiertos=1)
        p.unroute(f"**{FEEDBACK}/*/reject")
        dialogo(p).get_by_role("button", name="Cancelar", exact=True).click()
        expect(vista).to_have_count(0)

    def sin_respuesta(ruta) -> None:
        """El servidor la modera, pero la respuesta no llega."""
        assert ruta.fetch().status == 200
        ruta.abort()

    with c.caso("FB-13", "Si la respuesta se pierde, reintentar dice que ya estaba moderada, sin atribuírselo a nadie"):
        p.route(f"**{FEEDBACK}/*/moderate", sin_respuesta)
        vista = fila(p, textos["perdida"])
        vista.get_by_role("button", name="Aprobar").click()
        si = dialogo(p).get_by_role("button", name="Sí, aprobar", exact=True)
        si.click()
        error = dialogo(p).locator(".form-dialog__error")
        expect(error).to_be_visible()
        expect(error).not_to_contain_text("ya estaba moderada")
        assert estado_de(sa, por["perdida"]) == "APPROVED"
        si.click()
        expect(error).to_contain_text("Esta opinión ya estaba moderada")
        expect(error).not_to_contain_text("persona")
        dialogo(p).get_by_role("button", name="Cancelar", exact=True).click()
        expect(vista).to_have_count(0)
        p.unroute(f"**{FEEDBACK}/*/moderate")

    with c.caso("FB-14", "Cancelar con el pedido en vuelo relee la lista: si el servidor ya la moderó, sale"):
        retenidos: list = []

        def retener(ruta) -> None:
            assert ruta.fetch().status == 200  # el servidor la modera, y la pantalla se queda esperando
            retenidos.append(ruta)

        p.route(f"**{FEEDBACK}/*/moderate", retener)
        vista = fila(p, textos["cancelada"])
        vista.get_by_role("button", name="Aprobar").click()
        dialogo(p).get_by_role("button", name="Sí, aprobar", exact=True).click()
        for _ in range(50):
            if retenidos:
                break
            p.wait_for_timeout(100)
        assert len(retenidos) == 1 and estado_de(sa, por["cancelada"]) == "APPROVED", retenidos
        expect(vista).to_have_count(1)  # la pantalla todavía no lo sabe
        enviado = consulta(p, lambda: dialogo(p).get_by_role("button", name="Cancelar", exact=True).click())
        assert enviado == {"status": "PENDING"}, enviado
        expect(vista).to_have_count(0)
        contador(p, 5)  # vuelve la del 404 simulado: en el servidor sigue pendiente
        foco_en(p, p.locator(".feedlist-resultados"))
        retenidos[0].abort()
        p.unroute(f"**{FEEDBACK}/*/moderate")

    with c.caso("FB-15", "Si fallan los organismos o las localidades, se modera igual: lo dice la bandeja y no el diálogo global"):
        catalogos = ("**/api/organism", "**/api/location")
        pedidos_caidos: list[str] = []

        def caido(ruta) -> None:
            pedidos_caidos.append(urlparse(ruta.request.url).path)
            ruta.fulfill(status=500, content_type="application/json", body='{"code": 5000}')

        for catalogo in catalogos:
            p.route(catalogo, caido)
        ir(p, RUTA)
        aviso = p.locator(".feedlist-aviso")
        expect(aviso).to_contain_text("No pudimos cargar todos los nombres")
        comparar(p, opiniones(sa))
        sin_dialogo_global(p)
        bandeja(p, "Aprobadas")
        comparar(p, opiniones(sa, "APPROVED"))
        sin_dialogo_global(p)
        assert {"/api/organism", "/api/location"} <= set(pedidos_caidos), pedidos_caidos
        for catalogo in catalogos:
            p.unroute(catalogo)
        consulta(p, lambda: aviso.get_by_role("button", name="Reintentar").click())
        expect(aviso).to_have_count(0)
        expect(p.locator("#feedlist-organismo")).to_be_visible()
        foco_en(p, p.locator(".feedlist-resultados"))

    with c.caso("FB-16", "Sin opiniones, cada bandeja tiene su vacío; si la carga falla, lo dice y se puede reintentar"):
        # No se puede vaciar la base de otras corridas: se simula la respuesta sin datos.
        vacia = {"code": 2013, "details": None, "data": []}
        p.route(f"**{FEEDBACK}?*", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(vacia)))
        ir(p, RUTA)
        panel = contenido(p).locator(".state-panel")
        expect(panel).to_contain_text("No hay opiniones pendientes")
        expect(panel.get_by_role("button")).to_have_count(0)
        bandeja(p, "Aprobadas")
        expect(panel).to_contain_text("Todavía no hay opiniones aprobadas")
        p.unroute(f"**{FEEDBACK}?*")
        p.route(f"**{FEEDBACK}?*", lambda r: r.fulfill(status=500, content_type="application/json", body="{}"))
        p.get_by_role("radio", name="Pendientes", exact=True).click()
        error = contenido(p).locator("[role=alert]")
        expect(error).to_contain_text("No pudimos cargar las opiniones")
        expect(p.locator(".list-toolbar__count")).to_have_text("")
        assert p.locator("mat-dialog-container").count() == 0, "se abrió el diálogo global"
        p.unroute(f"**{FEEDBACK}?*")
        consulta(p, lambda: error.get_by_role("button", name="Reintentar").click())
        comparar(p, opiniones(sa))
        foco_en(p, p.locator(".feedlist-resultados"))

    q = c.pagina(ADMIN_BACKOFFICE)

    with c.caso("FB-17", "ADMIN_BACKOFFICE modera sin ver trámite ni organismo: se lo dice, sin pedir lo que le da 403"):
        for ruta in (FICHAS, "/api/organism"):
            assert ab.pedir("GET", ruta)[0] == 403, f"{ruta} ya no da 403: la pantalla puede mostrar más"
        rechazos: list[str] = []
        pedidos: list[str] = []
        q.on("response", lambda r: rechazos.append(f"{r.status} {r.url}") if r.status >= 400 else None)
        q.on("request", lambda r: pedidos.append(urlparse(r.url).path))
        consulta(q, lambda: q.locator(".admin-layout__nav-item", has_text="Feedback").click())
        comparar(q, opiniones(ab))
        expect(q.locator(".feedlist-aviso")).to_contain_text("Con tus permisos no se puede ver de qué trámite habla")
        expect(q.locator("#feedlist-valoracion")).to_be_visible()
        assert q.locator("#feedlist-organismo").count() == 0, "ofrece un filtro sin opciones"
        buscar(q, textos["ab"], 1)
        expect(filas(q)).to_contain_text("Trámite no disponible")
        filas(q).get_by_role("button", name="Aprobar").click()
        confirmar(q, "Sí, aprobar")
        expect(q.get_by_text("Opinión aprobada", exact=True)).to_be_visible()
        assert estado_de(sa, por["ab"]) == "APPROVED"
        q.wait_for_timeout(500)
        assert FEEDBACK in pedidos, "no se registraron los pedidos"
        assert rechazos == [] and FICHAS not in pedidos and "/api/organism" not in pedidos, (rechazos, pedidos)
        assert q.locator("mat-dialog-container").count() == 0, "se abrió un diálogo de error"

    r = c.pagina(ADMIN_ORGANISMO)

    with c.caso("FB-18", "ADMIN_ORGANIZATION no la ve en el menú ni en los comandos, y por URL no entra"):
        assert ao.pedir("GET", FEEDBACK)[0] == 403
        menu = r.locator(".admin-layout__nav-item")
        expect(menu.filter(has_text="Usuarios")).to_be_visible()  # el menú ya se dibujó
        expect(p.locator(".admin-layout__nav-item").filter(has_text="Feedback")).to_be_visible()  # control: SUPERADMIN sí
        assert menu.filter(has_text="Feedback").count() == 0, "la ve en el menú"
        p.locator(".admin-layout__search-input").fill("Moderar opiniones")
        expect(p.get_by_role("option").filter(has_text="Moderar opiniones")).to_be_visible()
        comandos = r.locator(".admin-layout__search-input")
        comandos.fill("Usuarios")
        expect(r.get_by_role("option").first).to_contain_text("Usuarios")
        comandos.fill("Moderar opiniones")
        expect(r.get_by_role("option").filter(has_text="Usuarios")).to_have_count(0)
        assert r.get_by_role("option").filter(has_text="Moderar opiniones").count() == 0, "lo ofrece como comando"
        vistos: list[str] = []
        r.on("request", lambda x: vistos.append(x.url) if FEEDBACK in x.url else None)
        ir(r, RUTA)
        expect(r.locator(".admin-layout__nav-item").filter(has_text="Usuarios")).to_be_visible()
        r.wait_for_timeout(800)
        assert not r.url.endswith(RUTA), r.url
        assert r.locator("app-feedback-list").count() == 0 and vistos == [], vistos


def main() -> None:
    with Corrida("05_feedback") as c:
        casos(c, Api(SUPERADMIN))
    c.terminar()


if __name__ == "__main__":
    main()
