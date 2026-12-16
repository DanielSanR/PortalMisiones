"""Tramo 4 · Auditoría real: filtros y paginado del servidor, detalle de un evento y acceso solo para SUPERADMIN.

    py -3.12 e2e/tramos/04_auditoria.py

Cada corrida crea su propio administrador y todo lo que hace queda a su nombre: filtrando por él, lo que se ve es
exactamente lo de la corrida. Lo que muestra la pantalla se compara con lo que devuelve la API.
"""
import json
import re
from datetime import datetime, timedelta
from urllib.parse import parse_qs, urlencode, urlparse

from playwright.sync_api import Locator, Page, expect

from comun import (
    ADMIN_BACKOFFICE, ADMIN_ORGANISMO, ARGENTINA, ORGANISMO_SILICON, ROL_AGENT, SUPERADMIN, Api, Corrida, adoptar, asignar,
    confirmar, contenido, crear_ficha, crear_plantilla, crear_usuario, dialogo, elegir_opcion, hora_local, ir, plano,
)

FICHAS = "/api/organism-procedure-location"
TIPOS = {
    "PROCEDURE_TEMPLATE": "Plantilla provincial", "PROCEDURE_TEMPLATE_ASSIGNMENT": "Asignación de plantilla",
    "ORGANISM_PROCEDURE_LOCATION": "Ficha por localidad", "USER": "Usuario",
    "USER_ROLE_ASSIGNMENT": "Asignación de rol", "ROLE": "Rol", "PERMISSION": "Permiso",
}
ACCIONES = {
    "CREATE": "Creación", "UPDATE": "Edición", "DELETE": "Baja", "PUBLISH": "Publicación", "UNPUBLISH": "Despublicación",
    "REJECT": "Rechazo", "ASSIGN": "Asignación", "STATUS_CHANGE": "Cambio de estado",
}


def auditoria(api: Api, **filtros) -> dict:
    return api.ok("GET", f"/api/audit?{urlencode({'page': 0, 'size': 10, **filtros})}")


def esperadas(pagina: dict, emails: dict[str, str]) -> list[list[str]]:
    """Tipo, acción, usuario y fecha de cada fila, según la API."""
    return [[TIPOS[e["entityType"]], ACCIONES[e["action"]], emails[e["actorUserId"]], hora_local(e["createdAt"])]
            for e in pagina["content"]]


def filas(p: Page) -> Locator:
    return contenido(p).locator("tbody tr")


def comparar(p: Page, pagina: dict, emails: dict[str, str]) -> None:
    """Lo que se ve (contador y filas, en orden) es lo que devuelve la API."""
    total = pagina["totalElements"]
    expect(p.locator(".list-toolbar__count")).to_have_text(re.compile(rf"^\s*{total} registros?\s*$"))
    expect(filas(p)).to_have_count(len(pagina["content"]))
    for fila, datos in zip(filas(p).all(), esperadas(pagina, emails)):
        for dato in datos:
            expect(fila).to_contain_text(dato)


def consulta(p: Page, accion) -> dict[str, str]:
    """Parámetros del `GET /api/audit` que dispara la acción, una vez respondido."""
    with p.expect_response(lambda r: "/api/audit?" in r.url) as respuesta:
        accion()
    assert respuesta.value.status == 200, respuesta.value.text()
    return {clave: valor[0] for clave, valor in parse_qs(urlparse(respuesta.value.url).query).items()}


def escribir_fecha(p: Page, campo: str, dia: datetime) -> None:
    p.locator(f"#auditlist-{campo}").fill(dia.strftime("%d/%m/%Y"))


def foco_en(p: Page, selector: str) -> None:
    """El foco está ahí y sigue ahí después de redibujar."""
    expect(p.locator(selector)).to_be_focused()
    p.wait_for_timeout(500)
    expect(p.locator(selector)).to_be_focused()


def abrir_detalle(p: Page, fila: Locator) -> Locator:
    fila.locator(".row-action--icon").click()
    expect(dialogo(p)).to_contain_text("Fecha y hora")
    return dialogo(p)


def panel(d: Locator, lado: str) -> str:
    return plano(d.locator(f".auditdet-diff__panel--{lado}").inner_text())


def casos(c: Corrida, sa: Api) -> None:
    s = c.id
    rol_ab = next(r["id"] for r in sa.ok("GET", "/api/role") if r["code"] == "ADMIN_BACKOFFICE")
    actor = crear_usuario(sa, f"auditor.{s}@misiones.gov.ar", rol_ab, None, "Auditor")
    agente = crear_usuario(sa, f"agente.{s}@misiones.gov.ar", ROL_AGENT, ORGANISMO_SILICON, "Agente")
    propio = Api(actor["email"])
    plantillas = [crear_plantilla(propio, f"Obtener el permiso {s} {i:02}", f"aud-{s}-{i:02}") for i in range(11)]
    ao = Api(ADMIN_ORGANISMO)
    adopcion = adoptar(ao, plantillas[0]["id"], ORGANISMO_SILICON)["id"]
    ficha = crear_ficha(ao, adopcion, ao.ok("GET", "/api/location")[0]["id"], f"aud-{s}-ficha")["id"]
    ao.ok("POST", f"{FICHAS}/{ficha}/submit-review")
    sa.ok("POST", f"{FICHAS}/{ficha}/reject", {"reason": f"Falta el costo {s}"})
    propio.ok("PUT", f"/api/procedure-template/{plantillas[0]['id']}",
              {"slugBase": f"aud-{s}-00", "titleBase": f"Renovar el permiso {s}", "active": True})

    emails = {u["id"]: u["email"] for u in sa.ok("GET", "/api/user")}
    del_actor = {"actorUserId": actor["id"]}
    assert auditoria(sa, **del_actor)["totalElements"] == 12, "11 plantillas y una edición"
    hoy = datetime.now(ARGENTINA)

    p = c.pagina(SUPERADMIN)

    with c.caso("AUD-01", "Una acción hecha por la UI aparece primera, con su registro, acción, usuario y hora"):
        ir(p, "/dashboard/usuarios/lista")
        expect(filas(p).first).to_be_visible()
        p.locator(".list-search__input").fill(agente["email"])
        expect(filas(p)).to_have_count(1)
        filas(p).first.locator(".row-action--icon").click()
        p.locator("[mat-menu-item]", has_text="Desactivar cuenta").click()
        confirmar(p, "Sí, desactivar")
        expect(filas(p).first).to_contain_text("Inactiva")
        p.locator(".admin-layout__nav-item", has_text="Auditoría").click()
        p.wait_for_url("**/dashboard/auditoria")
        primera = filas(p).first
        for dato in (agente["email"], "Usuario", "Cambio de estado", SUPERADMIN):
            expect(primera).to_contain_text(dato)
        vista = datetime.strptime(re.search(r"\d\d/\d\d/\d{4} \d\d:\d\d", plano(primera.inner_text()))[0], "%d/%m/%Y %H:%M")
        atraso = datetime.now(ARGENTINA).replace(tzinfo=None) - vista
        assert timedelta(0) <= atraso < timedelta(minutes=3), f"muestra {vista}: {atraso} respecto de ahora"
        expect(p.locator(".form-aviso")).to_have_count(0)  # con el backend real no hay aviso de datos de ejemplo
        comparar(p, auditoria(sa), emails)

    with c.caso("AUD-02", "El detalle muestra solo lo que cambió, y al cerrarlo el foco vuelve a la fila"):
        d = abrir_detalle(p, filas(p).first)
        for dato in ("Detalle de cambio de estado", agente["email"], agente["id"], SUPERADMIN, "solo los datos que cambiaron"):
            expect(d).to_contain_text(dato)
        assert panel(d, "antes").endswith("Cuenta activa Sí"), panel(d, "antes")
        assert panel(d, "despues").endswith("Cuenta activa No"), panel(d, "despues")
        p.keyboard.press("Escape")
        expect(p.locator("mat-dialog-container")).to_have_count(0)
        expect(filas(p).first.locator(".row-action--icon")).to_be_focused()

    with c.caso("AUD-03", "Filtrar por usuario lo resuelve el servidor sobre todos los eventos"):
        enviado = consulta(p, lambda: elegir_opcion(p, "auditlist-actorId", actor["email"]))
        assert enviado == {"page": "0", "size": "10", **del_actor}, enviado
        comparar(p, auditoria(sa, **del_actor), emails)
        foco_en(p, "#auditlist-actorId")

    with c.caso("AUD-04", "Paginar trae la página siguiente con el mismo filtro y no pierde el foco"):
        enviado = consulta(p, lambda: p.get_by_role("button", name="Página siguiente").click())
        assert enviado == {"page": "1", "size": "10", **del_actor}, enviado
        segunda = auditoria(sa, **del_actor, page=1)
        assert len(segunda["content"]) == 2, segunda
        comparar(p, segunda, emails)
        expect(filas(p).last).to_contain_text(f"Obtener el permiso {s} 00")  # la más vieja
        siguiente = '[aria-label="Página siguiente"]'
        expect(p.locator(siguiente)).to_have_attribute("aria-disabled", "true")
        foco_en(p, siguiente)

    with c.caso("AUD-05", "Filtrar por acción vuelve a la primera página"):
        enviado = consulta(p, lambda: elegir_opcion(p, "auditlist-accion", "Edición"))
        assert enviado == {"page": "0", "size": "10", **del_actor, "action": "UPDATE"}, enviado
        comparar(p, auditoria(sa, **del_actor, action="UPDATE"), emails)
        expect(filas(p)).to_have_count(1)
        expect(filas(p).first).to_contain_text(f"Renovar el permiso {s}")

    with c.caso("AUD-06", "El detalle de un rechazo muestra el cambio de estado y el motivo"):
        consulta(p, lambda: elegir_opcion(p, "auditlist-actorId", SUPERADMIN))
        consulta(p, lambda: elegir_opcion(p, "auditlist-accion", "Rechazo"))
        expect(filas(p).first).to_contain_text(f"aud-{s}-ficha")
        d = abrir_detalle(p, filas(p).first)
        assert "Estado En revisión" in panel(d, "antes"), panel(d, "antes")
        assert f"Estado Rechazado Motivo del rechazo Falta el costo {s}" in panel(d, "despues"), panel(d, "despues")
        assert "Slug" not in panel(d, "despues"), "lista datos que no cambiaron"
        d.get_by_role("button", name="Cerrar", exact=True).click()
        expect(p.locator("mat-dialog-container")).to_have_count(0)
        expect(filas(p).first.locator(".row-action--icon")).to_be_focused()

    with c.caso("AUD-07", "Una combinación sin resultados tiene su propio vacío, y limpiar filtros la deshace"):
        consulta(p, lambda: elegir_opcion(p, "auditlist-tipo", "Permiso"))
        assert auditoria(sa, action="REJECT", entityType="PERMISSION")["totalElements"] == 0
        vacio = contenido(p).locator(".state-panel")
        expect(vacio).to_contain_text("Sin resultados")
        expect(p.locator(".list-toolbar__count")).to_have_text("0 registros")
        enviado = consulta(p, lambda: vacio.get_by_role("button", name="Limpiar filtros").click())
        assert enviado == {"page": "0", "size": "10"}, enviado
        comparar(p, auditoria(sa), emails)
        foco_en(p, "#auditlist-tipo")

    with c.caso("AUD-08", "Cada tipo y cada acción del filtro trae lo mismo que la API"):
        for campo, parametro, opciones in (("tipo", "entityType", TIPOS), ("accion", "action", ACCIONES)):
            for codigo, nombre in opciones.items():
                p.locator(f"#auditlist-{campo}").click()
                enviado = consulta(p, lambda: p.get_by_role("option", name=nombre, exact=True).click())
                assert enviado == {"page": "0", "size": "10", parametro: codigo}, enviado
                pagina = auditoria(sa, **{parametro: codigo})
                expect(p.locator(".list-toolbar__count")).to_have_text(re.compile(rf"^\s*{pagina['totalElements']} registros?\s*$"))
                if pagina["content"]:
                    comparar(p, pagina, emails)
                else:
                    expect(contenido(p).locator(".state-panel")).to_contain_text("Sin resultados")
            chip = p.locator("app-active-filters button").first
            consulta(p, lambda: chip.click())
            foco_en(p, f"#auditlist-{campo}")

    with c.caso("AUD-14", "Asignar y revocar una plantilla: el detalle trae los datos rotulados, con las fechas legibles"):
        def solo_asignaciones(primera: str) -> None:
            """La respuesta llegó, pero la tabla se redibuja después: se espera lo filtrado antes de abrir una fila."""
            total = auditoria(sa, entityType="PROCEDURE_TEMPLATE_ASSIGNMENT")["totalElements"]
            expect(p.locator(".list-toolbar__count")).to_have_text(re.compile(rf"^\s*{total} registros?\s*$"))
            expect(filas(p).first).to_contain_text("Asignación de plantilla")
            expect(filas(p).first).to_contain_text(primera)

        asignacion = asignar(plantillas[1]["id"], ORGANISMO_SILICON)
        consulta(p, lambda: elegir_opcion(p, "auditlist-tipo", "Asignación de plantilla"))
        solo_asignaciones("Creación")
        d = abrir_detalle(p, filas(p).first)
        for dato in (f"Plantilla provincial (ID) {plantillas[1]['id']}", "Estado de la asignación Pendiente", "Vigente desde 01/01/2026 00:00"):
            assert dato in panel(d, "despues"), panel(d, "despues")
        p.keyboard.press("Escape")
        expect(p.locator("mat-dialog-container")).to_have_count(0)
        sa.ok("DELETE", f"/api/procedure-template-assignment/{asignacion['id']}")
        chip = p.locator("app-active-filters button").first
        consulta(p, lambda: chip.click())
        consulta(p, lambda: elegir_opcion(p, "auditlist-tipo", "Asignación de plantilla"))
        solo_asignaciones("Baja")
        d = abrir_detalle(p, filas(p).first)
        assert "Estado de la asignación Pendiente" in panel(d, "antes"), panel(d, "antes")
        assert "Estado de la asignación Revocada" in panel(d, "despues"), panel(d, "despues")
        p.keyboard.press("Escape")
        expect(p.locator("mat-dialog-container")).to_have_count(0)
        consulta(p, lambda: chip.click())

    with c.caso("AUD-09", "Las fechas son días de Argentina: hoy trae lo de la corrida; ayer, nada"):
        consulta(p, lambda: elegir_opcion(p, "auditlist-actorId", actor["email"]))
        consulta(p, lambda: escribir_fecha(p, "desde", hoy))
        enviado = consulta(p, lambda: escribir_fecha(p, "hasta", hoy))
        manana = hoy + timedelta(days=1)
        rango = {"from": f"{hoy:%Y-%m-%d}T03:00:00", "to": f"{manana:%Y-%m-%d}T02:59:59.999999"}
        assert enviado == {"page": "0", "size": "10", **del_actor, **rango}, enviado
        del_dia = auditoria(sa, **del_actor, **rango)
        assert del_dia["totalElements"] == 12, del_dia["totalElements"]
        comparar(p, del_dia, emails)
        ayer = hoy - timedelta(days=1)
        consulta(p, lambda: escribir_fecha(p, "desde", ayer))
        consulta(p, lambda: escribir_fecha(p, "hasta", ayer))
        expect(contenido(p).locator(".state-panel")).to_contain_text("Sin resultados")

    with c.caso("AUD-10", "Un rango invertido se explica y no se manda; lo aplicado sigue a la vista"):
        chips = p.locator("app-active-filters")
        pedidos: list[str] = []
        p.on("request", lambda r: pedidos.append(r.url) if "/api/audit?" in r.url else None)
        escribir_fecha(p, "desde", hoy)
        expect(p.locator("#auditlist-rango")).to_contain_text("«Desde» no puede ser posterior a «Hasta»")
        p.wait_for_timeout(800)
        assert pedidos == [], pedidos
        for chip in (f"Usuario: {actor['email']}", f"Desde: {ayer:%d/%m/%Y}", f"Hasta: {ayer:%d/%m/%Y}"):
            expect(chips).to_contain_text(chip)
        expect(contenido(p).locator(".state-panel")).to_contain_text("Sin resultados")
        # Un filtro que no es de fecha se aplica y se quita igual, con las fechas que ya valían.
        fechas_de_ayer = {"from": f"{ayer:%Y-%m-%d}T03:00:00", "to": f"{hoy:%Y-%m-%d}T02:59:59.999999"}
        enviado = consulta(p, lambda: elegir_opcion(p, "auditlist-accion", "Edición"))
        assert enviado == {"page": "0", "size": "10", **del_actor, **fechas_de_ayer, "action": "UPDATE"}, enviado
        enviado = consulta(p, lambda: chips.get_by_role("button", name="Acción").click())
        assert enviado == {"page": "0", "size": "10", **del_actor, **fechas_de_ayer}, enviado
        expect(chips).not_to_contain_text("Acción:")
        expect(p.locator("#auditlist-rango")).to_contain_text("«Desde» no puede ser posterior a «Hasta»")
        enviado = consulta(p, lambda: escribir_fecha(p, "hasta", hoy))
        assert enviado == {"page": "0", "size": "10", **del_actor, **rango}, enviado
        expect(p.locator("#auditlist-rango")).to_have_text("")
        comparar(p, auditoria(sa, **del_actor, **rango), emails)

    with c.caso("AUD-11", "Sin el listado de usuarios la auditoría se ve igual, avisa y se puede reintentar"):
        # El backend responde así a TODA la lista si algún usuario quedó sin rol vigente.
        falla = {"code": 4029, "details": "texto interno", "data": None}
        p.route("**/api/user", lambda r: r.fulfill(status=403, content_type="application/json", body=json.dumps(falla)))
        ir(p, "/dashboard/auditoria")
        aviso = p.locator(".auditlist-aviso")
        expect(aviso).to_contain_text("No pudimos cargar los usuarios")
        expect(filas(p)).to_have_count(10)
        expect(filas(p).first).to_contain_text("Usuario no disponible")
        assert p.locator("mat-dialog-container").count() == 0, "se abrió el diálogo global de error"
        p.unroute("**/api/user")
        aviso.get_by_role("button", name="Reintentar").click()
        expect(aviso).to_have_count(0)
        comparar(p, auditoria(sa), emails)
        foco_en(p, "#auditlist-actorId")

    with c.caso("AUD-12", "Si la consulta falla lo dice sin diálogo global, y reintentar la recupera"):
        p.route("**/api/audit?*", lambda r: r.fulfill(status=500, content_type="application/json", body="{}"))
        elegir_opcion(p, "auditlist-tipo", "Permiso")
        error = contenido(p).locator("[role=alert]")
        expect(error).to_contain_text("No pudimos cargar la auditoría")
        expect(p.locator(".list-toolbar__count")).to_have_text("")
        assert p.locator("mat-dialog-container").count() == 0, "se abrió el diálogo global de error"
        p.unroute("**/api/audit?*")
        enviado = consulta(p, lambda: error.get_by_role("button", name="Reintentar").click())
        assert enviado == {"page": "0", "size": "10", "entityType": "PERMISSION"}, enviado
        expect(error).to_have_count(0)
        foco_en(p, ".auditlist-resultados")

    q = c.pagina(ADMIN_BACKOFFICE)

    with c.caso("AUD-13", "ADMIN_BACKOFFICE no la ve en el menú ni en los comandos, y por URL no entra"):
        menu = q.locator(".admin-layout__nav-item")
        expect(menu.filter(has_text="Usuarios")).to_be_visible()  # el menú ya se dibujó
        assert menu.filter(has_text="Auditoría").count() == 0, "la ve en el menú"
        # Control positivo: la misma búsqueda, como SUPERADMIN, sí la encuentra.
        p.locator(".admin-layout__search-input").fill("Auditoría")
        expect(p.get_by_role("option").filter(has_text="Auditoría")).to_be_visible()
        comandos = q.locator(".admin-layout__search-input")
        comandos.fill("Usuarios")
        expect(q.get_by_role("option").first).to_contain_text("Usuarios")
        comandos.fill("Auditoría")
        expect(q.get_by_role("option").filter(has_text="Usuarios")).to_have_count(0)
        assert q.get_by_role("option").filter(has_text="Auditoría").count() == 0, "la ofrece como comando"
        pedidos = []
        q.on("request", lambda r: pedidos.append(r.url) if "/api/audit" in r.url else None)
        ir(q, "/dashboard/auditoria")
        expect(q.locator(".admin-layout__nav-item").filter(has_text="Usuarios")).to_be_visible()
        q.wait_for_timeout(800)
        assert not q.url.endswith("/dashboard/auditoria"), q.url
        assert q.locator("app-auditoria-list").count() == 0 and pedidos == [], pedidos
        estado, _ = Api(ADMIN_BACKOFFICE).pedir("GET", "/api/audit")
        assert estado == 403, estado


def main() -> None:
    with Corrida("04_auditoria") as c:
        casos(c, Api(SUPERADMIN))
    c.terminar()


if __name__ == "__main__":
    main()
