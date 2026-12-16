"""Asignación de plantillas, tramo B · Asignar, adoptar, revocar y reactivar desde la pantalla Asignaciones.

    py -3.12 e2e/tramos/08_asignaciones.py

Prepara plantillas por API y opera la UI como SUPERADMIN (asigna), ADMIN_ORGANIZATION (adopta), AGENT (solo lee) y
ADMIN_BACKOFFICE (asigna, pero hoy no puede leer los organismos); después confirma cada cambio por API.
"""
import json
import re
from datetime import datetime, timedelta

from playwright.sync_api import Locator, Page, expect

from comun import (
    ADMIN_BACKOFFICE, ADMIN_ORGANISMO, ORGANISMO_SILICON, ORGANISMO_VICE, ROL_AGENT, SUPERADMIN, Api, Corrida, accion, asignar,
    buscar_en_lista, confirmar, contenido, crear_ficha, crear_plantilla, crear_usuario, cuerpo_asignacion, cuerpo_ficha, dialogo,
    elegir_opcion, ir, login_ui, plano,
)

ASIGNACIONES = "/api/procedure-template-assignment"
ADOPCIONES = "/api/organism-procedure"
FICHAS = "/api/organism-procedure-location"
LISTA = "/dashboard/tramites/asignaciones"
TRAMITES = "/dashboard/tramites/adopciones"
UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
EXITO = "mat-snack-bar-container"


def fecha(dias: int) -> datetime:
    return (datetime.now() + timedelta(days=dias)).replace(hour=0, minute=0, second=0, microsecond=0)


def dmy(cuando: datetime) -> str:
    return cuando.strftime("%d/%m/%Y")


def fila(p: Page, *textos: str) -> Locator:
    filas = contenido(p).locator("tbody tr")
    for texto in textos:
        filas = filas.filter(has_text=texto)
    return filas


def abrir_lista(p: Page, titulo: str) -> Locator:
    """La lista recién cargada y filtrada por el título, que es único en la corrida."""
    ir(p, LISTA)
    expect(contenido(p).locator("tbody tr").first).to_be_visible()
    buscar_en_lista(p, titulo)
    return fila(p, titulo)


def estado(de: Locator, esperado: str) -> None:
    expect(de.locator(".mat-column-estado .pill__label")).to_have_text(esperado)


def principal(de: Locator) -> Locator:
    return de.locator(".row-action:not(.row-action--icon)")


def menu(p: Page, de: Locator) -> Locator:
    de.locator(".row-action--icon").click()
    items = p.locator("[mat-menu-item]")
    expect(items.first).to_be_visible()
    return items


def motivo_de(boton: Locator) -> str:
    return plano(boton.evaluate(
        "b => (b.getAttribute('aria-describedby') || '').split(' ').map(i => document.getElementById(i)?.textContent || '').join(' ')"))


def no_hace_nada(p: Page, boton: Locator) -> None:
    expect(boton).to_have_attribute("aria-disabled", "true")
    boton.click(force=True)
    p.wait_for_timeout(1500)  # el diálogo se baja en diferido: antes de eso "no hay diálogo" siempre es cierto
    assert p.locator("mat-dialog-container").count() == 0, "se abrió un diálogo"


def escribir_fecha(p: Page, campo: str, cuando: datetime) -> None:
    p.locator(f"#{campo}").fill(dmy(cuando))
    p.locator(f"#{campo}").press("Tab")


def adoptar_ui(p: Page, de: Locator) -> tuple[str, str]:
    """Adopta desde la fila; devuelve (texto de la confirmación, id del trámite al que llevó)."""
    principal(de).click()
    texto = confirmar(p, "Sí, adoptar")
    p.wait_for_url(f"**{TRAMITES}/detalle/*")
    return texto, p.url.rsplit("/", 1)[1].split("?")[0]


def error_del_dialogo(p: Page) -> Locator:
    return dialogo(p).locator("[role=alert]")


def de_plantilla(api: Api, plantilla_id: str) -> list[dict]:
    return api.ok("GET", f"{ASIGNACIONES}?procedureTemplateId={plantilla_id}")


def publicada(ao: Api, tramite: str, localidad: str, slug: str) -> str:
    ficha = crear_ficha(ao, tramite, localidad, slug)["id"]
    ao.ok("POST", f"{FICHAS}/{ficha}/submit-review")
    ao.ok("POST", f"{FICHAS}/{ficha}/publish")
    return ficha


def casos(c: Corrida, sa: Api, ao: Api) -> None:
    s = c.id
    loc = sa.ok("GET", "/api/location")
    titulos = {k: f"{verbo} el permiso {s}" for k, verbo in {
        "ciclo": "Obtener", "solapada": "Renovar", "futura": "Solicitar", "vencida": "Tramitar", "trabada": "Pedir", "dos": "Registrar",
        "revocan": "Habilitar", "otra": "Inscribir", "foco": "Consultar",
        "vigencia": "Modificar", "cancelada": "Gestionar", "reactiva": "Validar", "inactiva": "Actualizar"}.items()}
    plantillas = {k: crear_plantilla(sa, t, f"asig-{s}-{k}")["id"] for k, t in titulos.items()}

    p = c.pagina(SUPERADMIN)
    q = c.pagina(ADMIN_ORGANISMO)
    organismo = sa.ok("GET", f"/api/organism/{ORGANISMO_SILICON}")["name"]
    ciclo: dict = {}

    # ── Ciclo completo ──
    with c.caso("ASIG-01", "SUPERADMIN asigna una plantilla desde la pantalla, vigente desde el inicio del día"):
        ir(p, LISTA)
        accion(p, "Asignar plantilla").click()
        elegir_opcion(p, "plantillaId", titulos["ciclo"])
        elegir_opcion(p, "organismoId", organismo)
        escribir_fecha(p, "vigenteHasta", fecha(60))
        dialogo(p).get_by_role("button", name="Asignar", exact=True).click()
        expect(p.locator(EXITO)).to_contain_text("Plantilla asignada")
        [ciclo["asignacion"]] = de_plantilla(sa, plantillas["ciclo"])
        a = ciclo["asignacion"]
        assert (a["organismId"], a["active"], a["adoptionStatus"]) == (ORGANISMO_SILICON, True, "PENDIENTE"), a
        assert (a["effectiveFrom"][:19], a["effectiveTo"][:19]) == (
            fecha(0).isoformat(), fecha(60).replace(hour=23, minute=59, second=59).isoformat()), a
        buscar_en_lista(p, titulos["ciclo"])
        estado(fila(p, titulos["ciclo"]), "Pendiente")

    with c.caso("ASIG-02", "El organismo la ve y la adopta: confirma con la vigencia que hereda y llega al trámite creado"):
        de = abrir_lista(q, titulos["ciclo"])
        estado(de, "Pendiente")
        assert de.locator(".row-action--icon").count() == 0, "el organismo ve acciones de quien asigna"
        assert accion(q, "Asignar plantilla").count() == 0, "el organismo ve «Asignar plantilla»"
        texto, ciclo["tramite"] = adoptar_ui(q, de)
        assert "Tu organismo va a ofrecer" in texto and f"del {dmy(fecha(0))} al {dmy(fecha(60))}" in texto, texto
        expect(q.locator("app-membrete")).to_contain_text(titulos["ciclo"])
        tramite = ao.ok("GET", f"{ADOPCIONES}/{ciclo['tramite']}")
        a = ciclo["asignacion"]
        assert [tramite[k] for k in ("assignmentId", "enabled", "effectiveFrom", "effectiveTo")] == [
            a["id"], True, a["effectiveFrom"], a["effectiveTo"]], tramite
        q.get_by_role("link", name="Ver asignación").click()
        q.wait_for_url(f"**{LISTA}?asignacion={a['id']}")
        expect(fila(q)).to_have_count(1)
        estado(fila(q, titulos["ciclo"]), "Adoptada")

    with c.caso("ASIG-03", "Cambiar la vigencia de una adoptada avisa que el trámite conserva la suya, y la conserva"):
        menu(p, abrir_lista(p, titulos["ciclo"])).filter(has_text="Cambiar vigencia").click()
        expect(dialogo(p)).to_contain_text("Las fechas del trámite que ya adoptó el organismo no cambian")
        expect(p.locator("#plantilla")).to_have_attribute("readonly", re.compile(".*"))
        escribir_fecha(p, "vigenteHasta", fecha(90))
        dialogo(p).get_by_role("button", name="Guardar cambios", exact=True).click()
        expect(p.locator(EXITO)).to_contain_text("Vigencia actualizada")
        [a] = de_plantilla(sa, plantillas["ciclo"])
        assert a["effectiveTo"][:10] == fecha(90).strftime("%Y-%m-%d"), a
        assert a["effectiveFrom"] == ciclo["asignacion"]["effectiveFrom"], a
        assert sa.ok("GET", f"{ADOPCIONES}/{ciclo['tramite']}")["effectiveTo"] == ciclo["asignacion"]["effectiveTo"]

    with c.caso("ASIG-04", "Revocar cuenta la cascada, deshabilita el trámite y despublica su ficha"):
        ciclo["ficha"] = publicada(ao, ciclo["tramite"], loc[0]["id"], f"asig-{s}-ciclo-f")
        assert ao.ok("GET", f"{FICHAS}/{ciclo['ficha']}")["publicationStatus"] == "PUBLICADO"
        de = abrir_lista(p, titulos["ciclo"])
        menu(p, de).filter(has_text="Revocar").click()
        texto = confirmar(p, "Sí, revocar")
        assert "queda deshabilitado" in texto and "ni el trámite ni las fichas vuelven" in texto, texto
        estado(de, "Revocada")
        assert sa.ok("GET", f"{ADOPCIONES}/{ciclo['tramite']}")["enabled"] is False
        assert sa.ok("GET", f"{FICHAS}/{ciclo['ficha']}")["publicationStatus"] == "DESPUBLICADO"

    with c.caso("ASIG-05", "Revocada, el organismo ya no la ve (y sí ve otra vigente)"):
        asignar(plantillas["otra"], ORGANISMO_SILICON)
        expect(abrir_lista(q, titulos["otra"])).to_have_count(1)
        buscar_en_lista(q, titulos["ciclo"])
        expect(contenido(q).locator(".state-panel__title")).to_have_text("Sin resultados")

    with c.caso("ASIG-06", "Reactivar no recupera el trámite: el organismo adopta de nuevo y se crea otro"):
        de = abrir_lista(p, titulos["ciclo"])
        expect(principal(de)).to_have_text(re.compile("Reactivar"))
        principal(de).click()
        assert "el trámite sigue deshabilitado" in confirmar(p, "Sí, reactivar")
        estado(de, "Pendiente")
        assert sa.ok("GET", f"{ADOPCIONES}/{ciclo['tramite']}")["enabled"] is False
        _, nuevo = adoptar_ui(q, abrir_lista(q, titulos["ciclo"]))
        assert nuevo != ciclo["tramite"], "reutilizó el trámite deshabilitado"
        assert sa.ok("GET", f"{ADOPCIONES}/{nuevo}")["enabled"] is True
        assert sa.ok("GET", f"{FICHAS}/{ciclo['ficha']}")["publicationStatus"] == "DESPUBLICADO"

    # ── Rechazos y estados ──
    with c.caso("ASIG-07", "Asignar encima de otra vigente: dice con qué período se pisa y no crea nada"):
        sa.ok("POST", ASIGNACIONES, cuerpo_asignacion(plantillas["solapada"], ORGANISMO_SILICON, effectiveTo=fecha(400).isoformat()))
        ir(p, f"{LISTA}/nueva")  # el enlace directo abre el mismo diálogo
        elegir_opcion(p, "plantillaId", titulos["solapada"])
        elegir_opcion(p, "organismoId", organismo)
        dialogo(p).get_by_role("button", name="Asignar", exact=True).click()
        banner = p.locator("app-form-error-banner")
        expect(banner).to_contain_text("No se pudo asignar")
        texto = plano(banner.inner_text())
        assert f"del 01/01/2026 al {dmy(fecha(400))}" in texto and "se superpone en vigencia" not in texto, texto
        assert len(de_plantilla(sa, plantillas["solapada"])) == 1
        # Con fechas que no se pisan, el mismo formulario guarda.
        escribir_fecha(p, "vigenteDesde", fecha(401))
        dialogo(p).get_by_role("button", name="Asignar", exact=True).click()
        expect(p.locator(EXITO)).to_contain_text("Plantilla asignada")
        assert len(de_plantilla(sa, plantillas["solapada"])) == 2

    with c.caso("ASIG-08", "Una futura se muestra programada: «Adoptar» no disponible y con el motivo; el organismo no la ve"):
        futura = sa.ok("POST", ASIGNACIONES, cuerpo_asignacion(plantillas["futura"], ORGANISMO_SILICON, effectiveFrom=fecha(30).isoformat()))
        assert futura["adoptionStatus"] == "PENDIENTE", futura  # el backend no la distingue
        de = abrir_lista(p, titulos["futura"])
        estado(de, "Programada")
        assert f"desde el {dmy(fecha(30))}" in motivo_de(principal(de)), motivo_de(principal(de))
        no_hace_nada(p, principal(de))
        codigo, res = ao.pedir("POST", f"{ASIGNACIONES}/{futura['id']}/adopt")
        assert (codigo, res.get("code")) == (404, 4073), res
        expect(abrir_lista(q, titulos["otra"])).to_have_count(1)
        buscar_en_lista(q, titulos["futura"])
        expect(contenido(q).locator(".state-panel__title")).to_have_text("Sin resultados")

    with c.caso("ASIG-09", "Una vencida que sigue adoptada se muestra vencida con su trámite, y extenderla la devuelve a adoptada"):
        a = asignar(plantillas["vencida"], ORGANISMO_SILICON)
        tramite = ao.ok("POST", f"{ASIGNACIONES}/{a['id']}/adopt")["id"]
        sa.ok("PUT", f"{ASIGNACIONES}/{a['id']}", cuerpo_asignacion(plantillas["vencida"], ORGANISMO_SILICON, effectiveTo="2026-02-01T00:00:00"))
        de = abrir_lista(p, titulos["vencida"])
        estado(de, "Vencida")
        assert "Ver trámite" in " ".join(menu(p, de).all_inner_texts())
        p.keyboard.press("Escape")
        # El organismo ya no puede leerla: el detalle de su trámite lo dice, sin enlace ni error.
        ir(q, f"{TRAMITES}/detalle/{tramite}")
        expect(q.locator("app-asignacion-de-adopcion")).to_contain_text("Tu cuenta no la puede ver en este momento")
        assert q.get_by_role("link", name="Ver asignación").count() == 0
        principal(de).click()
        escribir_fecha(p, "vigenteHasta", fecha(100))
        dialogo(p).get_by_role("button", name="Guardar cambios", exact=True).click()
        estado(de, "Adoptada")
        q.reload()
        expect(q.get_by_role("link", name="Ver asignación")).to_be_visible()

    with c.caso("ASIG-10", "Revocar con una ficha publicada e inactiva: 409, dice cómo destrabarlo y no cambia nada"):
        a = asignar(plantillas["trabada"], ORGANISMO_SILICON)
        tramite = ao.ok("POST", f"{ASIGNACIONES}/{a['id']}/adopt")["id"]
        slug = f"asig-{s}-trabada-f"
        ficha = publicada(ao, tramite, loc[0]["id"], slug)
        ao.ok("PUT", f"{FICHAS}/{ficha}", cuerpo_ficha(tramite, loc[0]["id"], slug, active=False))
        de = abrir_lista(p, titulos["trabada"])
        menu(p, de).filter(has_text="Revocar").click()
        dialogo(p).get_by_role("button", name="Sí, revocar", exact=True).click()
        expect(error_del_dialogo(p)).to_contain_text("No se revocó ni se despublicó nada")
        expect(error_del_dialogo(p)).to_contain_text("«Despublicar»")
        assert sa.ok("GET", f"{ASIGNACIONES}/{a['id']}")["adoptionStatus"] == "ADOPTADA"
        # El camino que indica el texto funciona: despublicar esa ficha y volver a revocar.
        dialogo(p).get_by_role("button", name="Cancelar", exact=True).click()
        ir(q, f"/dashboard/tramites/fichas/detalle/{ficha}")
        contenido(q).get_by_role("button", name="Despublicar", exact=True).click()
        confirmar(q, "Sí, despublicar")
        expect(q.locator("header.detail-header app-estado-badge")).to_have_text(re.compile("Despublicado"))
        menu(p, de).filter(has_text="Revocar").click()
        confirmar(p, "Sí, revocar")
        estado(de, "Revocada")

    # ── Dos personas a la vez ──
    with c.caso("ASIG-11", "Otra persona la adopta con la pantalla abierta: lo dice, no crea otro y al cerrar enlaza al trámite"):
        a = asignar(plantillas["dos"], ORGANISMO_SILICON)
        de = abrir_lista(q, titulos["dos"])
        estado(de, "Pendiente")
        tramite = sa.ok("POST", f"{ASIGNACIONES}/{a['id']}/adopt")["id"]
        principal(de).click()
        dialogo(q).get_by_role("button", name="Sí, adoptar", exact=True).click()
        expect(error_del_dialogo(q)).to_contain_text("No se creó otro trámite")
        dialogo(q).get_by_role("button", name="Cancelar", exact=True).click()
        estado(de, "Adoptada")
        assert len([x for x in sa.ok("GET", ADOPCIONES) if x["assignmentId"] == a["id"]]) == 1
        principal(de).click()
        q.wait_for_url(f"**{TRAMITES}/detalle/{tramite}")

    with c.caso("ASIG-12", "La revocan con la pantalla abierta: adoptar avisa que ya no se puede y la fila se va"):
        a = asignar(plantillas["revocan"], ORGANISMO_SILICON)
        de = abrir_lista(q, titulos["revocan"])
        estado(de, "Pendiente")
        sa.ok("DELETE", f"{ASIGNACIONES}/{a['id']}")
        principal(de).click()
        dialogo(q).get_by_role("button", name="Sí, adoptar", exact=True).click()
        expect(error_del_dialogo(q)).to_contain_text("ya no se puede adoptar")
        dialogo(q).get_by_role("button", name="Cancelar", exact=True).click()
        expect(contenido(q).locator(".state-panel__title")).to_have_text("Sin resultados")

    with c.caso("ASIG-13", "Cambiar la vigencia de una que acaban de revocar no la reactiva"):
        a = de_plantilla(sa, plantillas["otra"])[0]
        de = abrir_lista(p, titulos["otra"])
        menu(p, de).filter(has_text="Cambiar vigencia").click()
        escribir_fecha(p, "vigenteHasta", fecha(200))
        sa.ok("DELETE", f"{ASIGNACIONES}/{a['id']}")
        dialogo(p).get_by_role("button", name="Guardar cambios", exact=True).click()
        estado(de, "Revocada")
        actual = sa.ok("GET", f"{ASIGNACIONES}/{a['id']}")
        assert (actual["active"], actual["effectiveTo"][:10]) == (False, fecha(200).strftime("%Y-%m-%d")), actual

    # ── Otros roles ──
    with c.caso("ASIG-14", "AGENT ve las de su organismo sin ninguna acción; ni por la URL llega a asignar, y la API lo rechaza"):
        a = asignar(plantillas["foco"], ORGANISMO_SILICON)
        correo = f"agente.asig.{s}@silicon.gov.ar"
        crear_usuario(sa, correo, ROL_AGENT, ORGANISMO_SILICON, "Agente")
        r = c.pagina(correo)
        ir(r, f"{LISTA}?asignacion={a['id']}")
        estado(fila(r), "Pendiente")
        assert fila(r).locator("app-row-actions button").count() == 0, "AGENT ve acciones"
        assert accion(r, "Asignar plantilla").count() == 0, "AGENT ve «Asignar plantilla»"
        assert not UUID.search(plano(contenido(r).inner_text())), "la lista muestra un id"
        # Control: en la misma asignación, quien puede adoptar sí tiene el botón.
        ir(q, f"{LISTA}?asignacion={a['id']}")
        expect(principal(fila(q))).to_have_text(re.compile("Adoptar"))
        ir(r, f"{LISTA}/nueva")
        r.wait_for_url("**/dashboard/home")
        codigo, res = Api(correo).pedir("POST", f"{ASIGNACIONES}/{a['id']}/adopt")
        assert codigo == 403, res

    with c.caso("ASIG-15", "ADMIN_BACKOFFICE: «Asignar plantilla» a la vista, no disponible y con motivo; organismos sin nombre, sin ids"):
        b = c.pagina(ADMIN_BACKOFFICE)
        dialogos = []
        b.on("response", lambda res: dialogos.append(res.url) if res.status == 403 else None)
        de = abrir_lista(b, titulos["foco"])
        expect(de).to_contain_text("No disponible")
        assert "no tiene permiso para ver los organismos" in motivo_de(accion(b, "Asignar plantilla"))
        no_hace_nada(b, accion(b, "Asignar plantilla"))
        assert not UUID.search(plano(contenido(b).inner_text())), "la lista muestra un id"
        assert not dialogos, f"pidió algo que no puede leer: {dialogos}"
        assert [plano(t) for t in menu(b, de).all_inner_texts()] == ["Cambiar vigencia", "Revocar"]
        b.keyboard.press("Escape")
        # Por el enlace directo, la misma regla: el diálogo dice ese motivo en vez de un formulario que no se puede completar.
        ir(b, f"{LISTA}/nueva")
        expect(dialogo(b)).to_contain_text("no tiene permiso para ver los organismos")
        assert dialogo(b).locator("form").count() == 0, "muestra el formulario"
        assert not dialogos, f"pidió algo que no puede leer: {dialogos}"

    with c.caso("ASIG-16", "Con `READ_ORGANISM` en la sesión, a ADMIN_BACKOFFICE se le habilita sin cambiar código"):
        def con_permiso(ruta) -> None:
            cuerpo = ruta.fetch().json()
            cuerpo["data"]["permissions"].append("READ_ORGANISM")
            ruta.fulfill(status=200, content_type="application/json", body=json.dumps(cuerpo))
        catalogo = {"code": 2000, "data": sa.ok("GET", "/api/organism")}
        b = c.pagina(None)
        b.route("**/api/auth/me", con_permiso)
        b.route("**/api/organism", lambda ruta: ruta.fulfill(status=200, content_type="application/json", body=json.dumps(catalogo)))
        login_ui(b, ADMIN_BACKOFFICE)
        expect(abrir_lista(b, titulos["foco"])).to_contain_text(organismo)
        boton = accion(b, "Asignar plantilla")
        assert boton.get_attribute("aria-disabled") != "true", "sigue no disponible"
        boton.click()
        # Y la API, con su rol, la acepta.
        elegir_opcion(b, "plantillaId", titulos["futura"])
        elegir_opcion(b, "organismoId", sa.ok("GET", f"/api/organism/{ORGANISMO_VICE}")["name"])
        dialogo(b).get_by_role("button", name="Asignar", exact=True).click()
        expect(b.locator(EXITO)).to_contain_text("Plantilla asignada")
        assert ORGANISMO_VICE in [x["organismId"] for x in de_plantilla(sa, plantillas["futura"])]

    with c.caso("ASIG-17", "SUPERADMIN adopta en nombre de un organismo, y la confirmación dice cuál"):
        a = asignar(plantillas["solapada"], ORGANISMO_VICE)
        ir(p, f"{LISTA}?asignacion={a['id']}")
        texto, tramite = adoptar_ui(p, fila(p))
        nombre = sa.ok("GET", f"/api/organism/{ORGANISMO_VICE}")["name"]
        assert f"en nombre de {nombre}" in texto, texto
        assert sa.ok("GET", f"{ADOPCIONES}/{tramite}")["organismId"] == ORGANISMO_VICE

    # ── Filtros y enlaces ──
    with c.caso("ASIG-18", "Filtros por estado y organismo, con su chip; limpiar los quita"):
        de = abrir_lista(p, titulos["solapada"])
        expect(de).to_have_count(3)  # dos de Silicon (vigente y programada) y la de Vicegobernación
        contenido(p).get_by_label("Filtrar por organismo").click()
        p.get_by_role("option", name=organismo).first.click()
        expect(de).to_have_count(2)
        contenido(p).get_by_label("Filtrar por estado").click()
        p.get_by_role("option", name="Programada", exact=True).click()
        expect(de).to_have_count(1)
        estado(de, "Programada")
        expect(p.locator(".active-filters__chip", has_text="Estado: Programada")).to_be_visible()
        p.locator(".active-filters__limpiar").click()
        expect(p.locator(".active-filters__chip")).to_have_count(0)
        buscar_en_lista(p, titulos["solapada"])
        expect(de).to_have_count(3)

    with c.caso("ASIG-19", "Detalle de plantilla: los asignados con su estado, aparte de los que la adoptaron, y el enlace a la lista"):
        ir(p, f"/dashboard/tramites/plantillas/detalle/{plantillas['solapada']}")
        asignados = p.locator("section[aria-labelledby=plantdet-asignaciones]")
        adoptaron = p.locator("section[aria-labelledby=plantdet-adopciones]")
        expect(asignados.locator("li")).to_have_count(3)
        assert sorted(asignados.locator(".pill__label").all_inner_texts()) == ["Adoptada", "Pendiente", "Programada"]
        expect(adoptaron.locator("li")).to_have_count(1)
        expect(asignados).to_contain_text("A quiénes se la asignaron")
        asignados.get_by_role("link", name="Ver en Asignaciones").click()
        p.wait_for_url(f"**{LISTA}?plantilla={plantillas['solapada']}")
        expect(fila(p)).to_have_count(3)
        p.locator(".active-filters__quitar").first.click()
        p.wait_for_url(f"**{LISTA}")
        buscar_en_lista(p, titulos["foco"])  # de otra plantilla: con el filtro puesto no aparecería
        expect(fila(p, titulos["foco"])).to_have_count(1)

    with c.caso("ASIG-20", "Sin trámites del organismo, el vacío lleva a Asignaciones"):
        vacia = {"code": 2000, "data": []}
        q.route(f"**{ADOPCIONES}", lambda ruta: ruta.fulfill(status=200, content_type="application/json", body=json.dumps(vacia)))
        ir(q, TRAMITES)
        contenido(q).get_by_role("button", name="Ver asignaciones").click()
        q.wait_for_url(f"**{LISTA}")
        q.unroute(f"**{ADOPCIONES}")

    # ── Lo que cambió otra persona, o no se terminó de saber ──
    with c.caso("ASIG-23", "Cambiar una fecha no pisa la que cambió otra persona; si quedan invertidas lo dice y no guarda"):
        a = asignar(plantillas["vigencia"], ORGANISMO_SILICON)

        def actual() -> tuple[str, str | None]:
            guardada = sa.ok("GET", f"{ASIGNACIONES}/{a['id']}")
            return guardada["effectiveFrom"][:10], guardada["effectiveTo"] and guardada["effectiveTo"][:10]

        def otra_persona(hasta: datetime) -> None:
            desde = f"{actual()[0]}T00:00:00"
            cuerpo = cuerpo_asignacion(plantillas["vigencia"], ORGANISMO_SILICON, effectiveFrom=desde, effectiveTo=hasta.isoformat())
            sa.ok("PUT", f"{ASIGNACIONES}/{a['id']}", cuerpo)

        def abrir_vigencia() -> None:
            menu(p, de).filter(has_text="Cambiar vigencia").click()
            expect(p.locator("#vigenteDesde")).to_be_visible()

        iso = "%Y-%m-%d"
        de = abrir_lista(p, titulos["vigencia"])
        abrir_vigencia()
        expect(p.locator("#vigenteHasta")).to_have_value("")
        otra_persona(fecha(300))
        escribir_fecha(p, "vigenteDesde", fecha(-5))
        dialogo(p).get_by_role("button", name="Guardar cambios", exact=True).click()
        expect(p.locator(EXITO)).to_contain_text("Vigencia actualizada")
        assert actual() == (fecha(-5).strftime(iso), fecha(300).strftime(iso)), actual()

        abrir_vigencia()
        otra_persona(fecha(20))
        escribir_fecha(p, "vigenteDesde", fecha(50))
        dialogo(p).get_by_role("button", name="Guardar cambios", exact=True).click()
        expect(p.locator("app-form-error-banner")).to_contain_text("Otra persona cambió la vigencia mientras la editabas")
        expect(p.locator("app-form-error-banner")).to_contain_text(dmy(fecha(20)))
        assert actual() == (fecha(-5).strftime(iso), fecha(20).strftime(iso)), actual()
        # Lo que indica el texto funciona: al volver a abrirlo están las fechas actuales.
        dialogo(p).get_by_role("button", name="Cancelar", exact=True).click()
        p.get_by_role("button", name=re.compile("descartar", re.I)).last.click()
        expect(p.locator("mat-dialog-container")).to_have_count(0)
        abrir_vigencia()
        expect(p.locator("#vigenteHasta")).to_have_value(dmy(fecha(20)))
        dialogo(p).get_by_role("button", name="Cancelar", exact=True).click()

    with c.caso("ASIG-24", "Cancelar con la adopción en vuelo: cuando el backend responde, la fila muestra que quedó adoptada"):
        a = asignar(plantillas["cancelada"], ORGANISMO_SILICON)
        de = abrir_lista(q, titulos["cancelada"])
        en_vuelo: list = []
        ruta_adoptar = f"**{ASIGNACIONES}/{a['id']}/adopt"
        q.route(ruta_adoptar, lambda ruta: en_vuelo.append((ruta, ruta.fetch())))  # el backend ya adoptó; la respuesta no llega
        principal(de).click()
        dialogo(q).get_by_role("button", name="Sí, adoptar", exact=True).click()
        for _ in range(50):
            if en_vuelo:
                break
            q.wait_for_timeout(200)
        assert sa.ok("GET", f"{ASIGNACIONES}/{a['id']}")["adoptionStatus"] == "ADOPTADA"
        dialogo(q).get_by_role("button", name="Cancelar", exact=True).click()
        expect(q.locator("mat-dialog-container")).to_have_count(0)
        estado(de, "Pendiente")
        expect(principal(de)).to_be_disabled()  # no se puede repetir mientras el pedido sigue
        [(ruta, respuesta)] = en_vuelo
        ruta.fulfill(response=respuesta)
        estado(de, "Adoptada")
        expect(principal(de)).to_have_text(re.compile("Ver trámite"))
        q.unroute(ruta_adoptar)

    with c.caso("ASIG-25", "Reactivar una que se pisa con otra: dice con cuál y qué hacer, sin proponer fechas que ahí no se eligen"):
        a = asignar(plantillas["reactiva"], ORGANISMO_SILICON)
        sa.ok("DELETE", f"{ASIGNACIONES}/{a['id']}")
        otra = sa.ok("POST", ASIGNACIONES, cuerpo_asignacion(plantillas["reactiva"], ORGANISMO_SILICON, effectiveTo=fecha(70).isoformat()))
        ir(p, f"{LISTA}?asignacion={a['id']}")
        principal(fila(p)).click()
        dialogo(p).get_by_role("button", name="Sí, reactivar", exact=True).click()
        expect(error_del_dialogo(p)).to_contain_text("Para reactivar esta, primero buscá la otra")
        texto = plano(error_del_dialogo(p).inner_text())
        assert f"al {dmy(fecha(70))}" in texto and "otras fechas" not in texto, texto
        dialogo(p).get_by_role("button", name="Cancelar", exact=True).click()
        expect(p.locator("mat-dialog-container")).to_have_count(0)
        estado(fila(p), "Revocada")
        # El camino que indica el texto funciona.
        sa.ok("DELETE", f"{ASIGNACIONES}/{otra['id']}")
        principal(fila(p)).click()
        confirmar(p, "Sí, reactivar")
        estado(fila(p), "Pendiente")

    with c.caso("ASIG-26", "Plantilla desactivada: no se puede adoptar y dice por qué; el organismo no lee «Ya no está vigente»"):
        a = asignar(plantillas["inactiva"], ORGANISMO_SILICON)
        tramite = ao.ok("POST", f"{ASIGNACIONES}/{a['id']}/adopt")["id"]
        pendiente = asignar(plantillas["inactiva"], ORGANISMO_VICE)
        de = abrir_lista(p, titulos["inactiva"]).filter(has=p.locator(".mat-column-estado", has_text="Pendiente"))
        expect(de).to_have_count(1)
        assert principal(de).get_attribute("aria-disabled") != "true", "no se puede adoptar con la plantilla activa"
        sa.ok("DELETE", f"/api/procedure-template/{plantillas['inactiva']}")
        assert sa.ok("GET", f"{ASIGNACIONES}/{pendiente['id']}")["active"] is True
        ir(p, f"{LISTA}?asignacion={pendiente['id']}")
        assert "La plantilla está desactivada" in motivo_de(principal(fila(p))), motivo_de(principal(fila(p)))
        no_hace_nada(p, principal(fila(p)))
        ir(q, f"{TRAMITES}/detalle/{tramite}")
        valor = q.locator("app-asignacion-de-adopcion")
        expect(valor).to_contain_text("Tu cuenta no la puede ver en este momento")
        assert "vigente" not in plano(valor.inner_text())

    with c.caso("ASIG-27", "Si la asignación de un trámite no carga, lo dice y se puede reintentar"):
        [a] = de_plantilla(sa, plantillas["cancelada"])
        [tramite] = [x["id"] for x in ao.ok("GET", ADOPCIONES) if x["assignmentId"] == a["id"]]
        q.route(f"**{ASIGNACIONES}/{a['id']}", lambda ruta: ruta.fulfill(status=500, content_type="application/json", body='{"code": 5000}'))
        ir(q, f"{TRAMITES}/detalle/{tramite}")
        valor = q.locator("app-asignacion-de-adopcion")
        expect(valor).to_contain_text("No pudimos cargar la asignación.")
        expect(q.locator("mat-dialog-container")).to_have_count(0)
        q.unroute(f"**{ASIGNACIONES}/{a['id']}")
        valor.get_by_role("button", name="Reintentar").click()
        expect(valor.get_by_role("link", name="Ver asignación")).to_be_visible()

    # ── Teclado, foco y teléfono ──
    with c.caso("ASIG-21", "Con teclado: revocar devuelve el foco a la fila; Escape cierra y lo devuelve al menú"):
        de = abrir_lista(p, titulos["foco"])
        disparador = de.locator(".row-action--icon")

        def abrir_revocar() -> None:
            disparador.focus()
            p.keyboard.press("Enter")
            expect(p.locator("[mat-menu-item]").first).to_be_focused()
            p.keyboard.press("End")
            p.keyboard.press("Enter")
            expect(dialogo(p)).to_contain_text("¿Revocar la asignación?")
            expect(dialogo(p).locator(":focus")).to_have_count(1)
            p.wait_for_timeout(500)  # Material ignora Escape mientras dura la animación de apertura
        abrir_revocar()
        p.keyboard.press("Escape")
        expect(p.locator("mat-dialog-container")).to_have_count(0)
        expect(disparador).to_be_focused()
        abrir_revocar()
        boton = dialogo(p).get_by_role("button", name="Sí, revocar", exact=True)
        boton.focus()
        p.keyboard.press("Enter")
        estado(de, "Revocada")
        expect(principal(de)).to_be_focused()
        expect(principal(de)).to_have_text(re.compile("Reactivar"))

    with c.caso("ASIG-22", "En teléfono, la celda principal conserva organismo y vigencia, y nada se desborda"):
        p.set_viewport_size({"width": 390, "height": 844})
        de = abrir_lista(p, titulos["foco"])
        expect(de.locator(".cell-name__meta").first).to_be_visible()
        visible = plano(de.inner_text())
        assert all(dato in visible for dato in (organismo, "01/01/2026", "sin fin", "Revocada")), visible
        tapa = principal(de).bounding_box()["x"]
        for dato in de.locator(".cell-name > *").all():
            lugar = dato.bounding_box()
            assert lugar["x"] + lugar["width"] <= tapa, f"las acciones tapan «{plano(dato.inner_text())}»"
        ancho = p.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert ancho <= 0, f"la página se desborda {ancho}px"
        accion(p, "Asignar plantilla").click()
        expect(p.locator("#vigenteDesde")).to_be_visible()
        caja = dialogo(p).bounding_box()
        assert caja and caja["x"] >= 0 and caja["x"] + caja["width"] <= 390, caja


def main() -> None:
    with Corrida("08_asignaciones") as c:
        casos(c, Api(SUPERADMIN), Api(ADMIN_ORGANISMO))
    c.terminar()


if __name__ == "__main__":
    main()
