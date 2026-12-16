"""Tramo 3 · Adopciones (deshabilitar despublica) y usuarios (rol en la lista y lo que cada rol puede gestionar).

    py -3.12 e2e/tramos/03_adopciones_y_usuarios.py

Los casos de adopciones van como SUPERADMIN: editar y deshabilitar exigen alcance global (lo que ve el organismo está en
`07_permisos_adopcion.py`). Prepara por API dos trámites del organismo con sus fichas y un usuario por rol; después opera la UI y confirma por API.
"""
import re

from playwright.sync_api import Locator, Page, expect

from comun import (
    ADMIN_BACKOFFICE, ADMIN_ORGANISMO, CLAVE, ORGANISMO_SILICON, SUPERADMIN, Api, Corrida, accion, adoptar, buscar_en_lista, confirmar, contenido,
    crear_ficha, crear_plantilla, crear_usuario, cuerpo_ficha, dialogo, ir, plano,
)

ADOPCIONES = "/api/organism-procedure"
FICHAS = "/api/organism-procedure-location"
# Código del rol → cómo lo nombra la UI (`ROLE_TO_SPANISH`).
ROLES = {
    "SUPERADMIN": "Super Administrador", "ADMIN_BACKOFFICE": "Administrador de Backoffice",
    "ADMIN_ORGANIZATION": "Administrador de Organismo", "AGENT": "Operador", "MANAGER": "Visualizador", "USER": "Usuario",
}


def publicar(api: Api, ficha_id: str) -> None:
    for paso in ("submit-review", "publish"):
        api.ok("POST", f"{FICHAS}/{ficha_id}/{paso}")


def ficha(api: Api, ficha_id: str) -> tuple[str, int]:
    """(estado, versión)."""
    f = api.ok("GET", f"{FICHAS}/{ficha_id}")
    return f["publicationStatus"], f["currentVersionNumber"]


def habilitada(api: Api, adopcion_id: str) -> bool:
    return api.ok("GET", f"{ADOPCIONES}/{adopcion_id}")["enabled"]


def por_menu(p: Page, nombre: str) -> None:
    """Navega sin recargar la página: lo que los facades tengan en memoria sigue ahí."""
    enlace = p.locator(".admin-layout__nav-item", has_text=nombre)
    destino = enlace.get_attribute("href")
    enlace.click()
    # Hasta que la ruta cambia sigue a la vista la lista anterior: buscar ahí se perdería.
    p.wait_for_url(f"**{destino}")


def buscar(p: Page, texto: str) -> None:
    """Espera a que la lista cargue antes de escribir, y filtra."""
    expect(contenido(p).locator("tbody tr").first).to_be_visible()
    buscar_en_lista(p, texto)


def fila(p: Page, *textos: str) -> Locator:
    """Filas que contienen todos los textos."""
    filas = contenido(p).locator("tbody tr")
    for texto in textos:
        filas = filas.filter(has_text=texto)
    return filas


def foco_en_pantalla(p: Page) -> None:
    """El foco quedó en un control o título de la pantalla, no en `body`."""
    p.wait_for_function("document.activeElement && document.activeElement !== document.body")
    p.wait_for_timeout(500)  # que no se pierda después, al redibujar
    assert p.evaluate("document.activeElement.tagName") != "BODY", "el foco cayó en body"


def abrir_menu(p: Page, de: Locator) -> list[str]:
    de.locator(".row-action--icon").click()
    items = p.locator("[mat-menu-item]")
    expect(items.first).to_be_visible()
    return [plano(t) for t in items.all_inner_texts()]


def guardar_credencial(p: Page, valores: dict[str, str]) -> None:
    d = dialogo(p)
    for campo, valor in valores.items():
        d.locator(f"#{campo}").fill(valor)
    d.locator("button[type=submit]").click()
    expect(p.locator("mat-dialog-container")).to_have_count(0)


def casos_adopciones(c: Corrida, sa: Api, ao: Api) -> None:
    s = c.id
    loc = ao.ok("GET", "/api/location")
    titulo, trabada_titulo = f"Obtener la licencia {s}", f"Renovar la licencia {s}"
    adopcion = adoptar(ao, crear_plantilla(sa, titulo, f"lic-{s}")["id"], ORGANISMO_SILICON)["id"]
    publicada = crear_ficha(ao, adopcion, loc[0]["id"], f"lic-{s}-pub")["id"]
    borrador = crear_ficha(ao, adopcion, loc[1]["id"], f"lic-{s}-bor")["id"]
    publicar(ao, publicada)

    plantilla_trabada = crear_plantilla(sa, trabada_titulo, f"ren-{s}")["id"]
    trabada = adoptar(ao, plantilla_trabada, ORGANISMO_SILICON)["id"]
    inactiva = crear_ficha(ao, trabada, loc[0]["id"], f"ren-{s}-ina")["id"]
    activa = crear_ficha(ao, trabada, loc[1]["id"], f"ren-{s}-act")["id"]
    for f in (inactiva, activa):
        publicar(ao, f)
    ao.ok("PUT", f"{FICHAS}/{inactiva}", cuerpo_ficha(trabada, loc[0]["id"], f"ren-{s}-ina", active=False))
    assert ficha(ao, inactiva)[0] == "PUBLICADO", "el backend ya no deja publicada una ficha que se desactiva"

    p = c.pagina(SUPERADMIN)

    with c.caso("ADOP-01", "El detalle de un trámite habilitado no ofrece apagarlo desde el formulario"):
        ir(p, "/dashboard/tramites/fichas")  # deja las fichas en memoria: ADOP-03 comprueba que no queden viejas
        buscar(p, titulo)
        expect(fila(p, titulo, loc[0]["name"]).locator("app-estado-badge")).to_have_text(re.compile(r"^\s*Publicado\s*$"))
        por_menu(p, "Trámites del organismo")
        buscar(p, titulo)
        fila(p, titulo).locator("a.adoplist-plantilla").click()
        expect(p.locator("#adopdet-editar")).to_have_text("Vigencia")
        expect(p.locator("app-dynamic-form input").first).to_be_visible()
        expect(p.locator("app-dynamic-form mat-slide-toggle")).to_have_count(0)

    with c.caso("ADOP-02", "Deshabilitar avisa, despublica la publicada y no toca el borrador"):
        expect(p.locator(".fichasadop-item")).to_have_count(2)
        accion(p, "Deshabilitar").click()
        texto = confirmar(p, "Sí, deshabilitar")
        assert "Su ficha publicada queda despublicada, y eso no se puede deshacer" in texto, texto
        assert "no vuelven al portal" in texto, texto
        p.wait_for_url("**/dashboard/tramites/adopciones")
        assert not habilitada(ao, adopcion)
        assert (ficha(ao, publicada), ficha(ao, borrador)) == (("DESPUBLICADO", 4), ("BORRADOR", 1))
        foco_en_pantalla(p)

    with c.caso("ADOP-03", "Fichas por localidad muestra la despublicada (sin recargar la página)"):
        por_menu(p, "Fichas por localidad")
        buscar(p, titulo)
        expect(fila(p, titulo, loc[0]["name"]).locator("app-estado-badge")).to_have_text(re.compile(r"^\s*Despublicado\s*$"))
        expect(fila(p, titulo, loc[1]["name"]).locator("app-estado-badge")).to_have_text(re.compile(r"^\s*Borrador\s*$"))

    with c.caso("ADOP-04", "Rehabilitar avisa y no vuelve a publicar"):
        ir(p, f"/dashboard/tramites/adopciones/detalle/{adopcion}")
        expect(p.locator("#adopdet-editar")).to_have_text("Vigencia y estado")
        agregar = p.get_by_role("button", name="Agregar ficha por localidad")
        expect(agregar).to_have_attribute("aria-disabled", "true")
        expect(p.locator(".form-toggle__aviso--alerta")).to_have_count(0)
        p.locator("app-dynamic-form mat-slide-toggle button").click()
        expect(p.locator(".form-toggle__aviso--alerta")).to_contain_text("Las fichas despublicadas no vuelven al portal")
        p.get_by_role("button", name="Guardar cambios").click()
        expect(p.locator("mat-snack-bar-container")).to_contain_text("Trámite del organismo habilitado")
        expect(p.locator("app-dynamic-form mat-slide-toggle")).to_have_count(0)
        expect(p.get_by_role("link", name="Agregar ficha por localidad")).to_be_visible()  # la sección se releyó
        expect(p.locator(".fichasadop-item", has_text=loc[0]["name"])).to_contain_text("Despublicado")
        foco_en_pantalla(p)
        assert habilitada(ao, adopcion)
        assert (ficha(ao, publicada), ficha(ao, borrador)) == (("DESPUBLICADO", 4), ("BORRADOR", 1))

    with c.caso("ADOP-05", "Con una ficha publicada e inactiva: 409 con texto propio y nada cambia"):
        por_menu(p, "Trámites del organismo")
        buscar(p, trabada_titulo)
        abrir_menu(p, fila(p, trabada_titulo))
        p.locator("[mat-menu-item]", has_text="Deshabilitar").click()
        d = dialogo(p)
        expect(d).to_contain_text("Las fichas que tenga publicadas quedan despublicadas")
        d.get_by_role("button", name="Sí, deshabilitar", exact=True).click()
        error = d.locator("[role=alert]")
        expect(error).to_contain_text("No se deshabilitó ni se despublicó nada")
        expect(error).to_contain_text("«Despublicar»")
        assert "transición" not in error.inner_text(), error.inner_text()
        d.get_by_role("button", name="Cancelar", exact=True).click()
        expect(p.locator("mat-dialog-container")).to_have_count(0)
        expect(fila(p, trabada_titulo).locator(".row-action--icon")).to_be_focused()
        assert habilitada(ao, trabada)
        assert (ficha(ao, inactiva)[0], ficha(ao, activa)) == ("PUBLICADO", ("PUBLICADO", 3))
        estado, res = sa.pedir("DELETE", f"{ADOPCIONES}/{trabada}")
        assert (estado, res.get("code")) == (409, 4077), res

    with c.caso("ADOP-06", "Lo que dice ese texto lo destraba, también con el trámite vencido"):
        sa.ok("PUT", f"{ADOPCIONES}/{trabada}", {
            "procedureTemplateId": plantilla_trabada, "organismId": ORGANISMO_SILICON, "enabled": True,
            "effectiveFrom": "2026-01-01T00:00:00", "effectiveTo": "2026-02-01T00:00:00"})
        # Vencido, guardar la ficha no es una salida: el backend exige el trámite vigente.
        estado, res = ao.pedir("PUT", f"{FICHAS}/{inactiva}",
                               cuerpo_ficha(trabada, loc[0]["id"], f"ren-{s}-ina", active=False))
        assert (estado, res.get("code")) == (404, 4073), res
        fila(p, trabada_titulo).locator("a.adoplist-plantilla").click()
        expect(p.locator("app-membrete")).to_contain_text("Vencid")
        p.locator(".fichasadop-item", has_text=loc[0]["name"]).locator("a").click()
        p.wait_for_url(f"**/fichas/detalle/{inactiva}")
        contenido(p).get_by_role("button", name="Despublicar", exact=True).click()
        texto = confirmar(p, "Sí, despublicar")
        assert "ya no se ve en el portal porque está desactivada" in texto, texto
        expect(p.locator("header.detail-header app-estado-badge")).to_have_text(re.compile(r"^\s*Despublicado\s*$"))
        expect(contenido(p).get_by_role("button", name="Despublicar", exact=True)).to_have_count(0)
        foco_en_pantalla(p)
        assert ficha(ao, inactiva)[0] == "DESPUBLICADO"
        assert ficha(ao, activa) == ("PUBLICADO", 3)
        por_menu(p, "Trámites del organismo")
        buscar(p, s)
        expect(fila(p, s)).to_have_count(2)
        abrir_menu(p, fila(p, trabada_titulo))
        p.locator("[mat-menu-item]", has_text="Deshabilitar").click()
        confirmar(p, "Sí, deshabilitar")
        expect(fila(p, s)).to_have_count(1)
        foco_en_pantalla(p)
        assert not habilitada(ao, trabada)
        assert ficha(ao, activa)[0] == "DESPUBLICADO"


def casos_usuarios(c: Corrida, sa: Api, ab: Api) -> None:
    s = c.id
    roles = {r["code"].removeprefix("ROLE_"): r for r in sa.ok("GET", "/api/role")}
    usuarios = {}
    for codigo in ROLES:
        organismo = ORGANISMO_SILICON if roles[codigo]["scopeType"] == "organismo" else None
        correo = f"{codigo.lower().replace('_', '')}.{s}@misiones.gov.ar"
        usuarios[codigo] = crear_usuario(sa, correo, roles[codigo]["id"], organismo, "Rol")

    p = c.pagina(SUPERADMIN)
    ir(p, "/dashboard/usuarios/lista")

    with c.caso("USR-01", "La lista muestra el rol de cada usuario, para todos los roles del seed"):
        buscar(p, s)
        expect(fila(p, s)).to_have_count(len(ROLES))
        for codigo, nombre in ROLES.items():
            expect(fila(p, usuarios[codigo]["email"]).locator(".usuarios-list__rol")).to_have_text(nombre)

    with c.caso("USR-02", "Filtrar por rol deja solo los de ese rol, con su chip, y se puede quitar"):
        p.locator("mat-select[aria-label='Filtrar por rol']").click()
        p.get_by_role("option", name=ROLES["MANAGER"], exact=True).click()
        expect(p.locator(".active-filters__chip", has_text="Rol: Visualizador")).to_be_visible()
        expect(fila(p, s)).to_have_count(1)
        expect(fila(p, s)).to_contain_text(usuarios["MANAGER"]["email"])
        p.locator(".list-search__input").fill("")
        total = sum((u["role"] or {}).get("code") == "MANAGER" for u in sa.ok("GET", "/api/user"))
        expect(p.locator(".list-toolbar__count")).to_have_text(f"{total} usuarios")
        p.locator(".active-filters__chip", has_text="Rol:").locator("button").click()
        expect(p.locator(".active-filters__chip")).to_have_count(0)
        buscar(p, s)
        expect(fila(p, s)).to_have_count(len(ROLES))

    q = c.pagina(ADMIN_BACKOFFICE)
    ir(q, "/dashboard/usuarios/lista")

    with c.caso("USR-03", "ADMIN_BACKOFFICE no ve acciones sobre cuentas privilegiadas (la API las rechaza con 4029)"):
        buscar(q, s)
        # El operador sí tiene menú: prueba que las acciones ya se dibujaron antes de mirar las que no lo tienen.
        expect(fila(q, usuarios["AGENT"]["email"]).locator(".row-action--icon")).to_be_visible()
        for codigo in ("SUPERADMIN", "ADMIN_BACKOFFICE"):
            u = usuarios[codigo]
            expect(fila(q, u["email"]).locator(".usuarios-list__rol")).to_have_text(ROLES[codigo])
            assert fila(q, u["email"]).locator("app-row-actions button").count() == 0, codigo
            for metodo, ruta, cuerpo in (
                ("PATCH", "change-email", {"newEmail": u["email"]}),
                ("PUT", "status-account", {"accountActive": True}),
                ("PUT", "change-password", {"newPassword": "Password123!"}),
            ):
                estado, res = ab.pedir(metodo, f"/api/user/{u['id']}/{ruta}", cuerpo)
                assert (estado, res.get("code")) == (403, 4029), (codigo, ruta, estado, res)

    with c.caso("USR-04", "ADMIN_BACKOFFICE sobre un operador: las acciones que ve funcionan"):
        u = usuarios["AGENT"]
        opciones = abrir_menu(q, fila(q, u["email"]))
        assert opciones == ["Cambiar email", "Cambiar contraseña", "Desactivar cuenta"], opciones
        q.locator("[mat-menu-item]", has_text="Cambiar email").click()
        nuevo, clave = f"operador.nuevo.{s}@misiones.gov.ar", "ClaveNueva123"
        guardar_credencial(q, {"email": nuevo})
        expect(fila(q, nuevo)).to_be_visible()
        assert sa.ok("GET", f"/api/user/{u['id']}")["email"] == nuevo
        abrir_menu(q, fila(q, nuevo))
        q.locator("[mat-menu-item]", has_text="Cambiar contraseña").click()
        guardar_credencial(q, {"nueva": clave, "repetida": clave})
        Api(nuevo, clave)  # entra con el email y la clave nuevos
        estado, _ = Api._pedir("POST", "/api/auth/login", {"email": nuevo, "password": CLAVE}, None)
        assert estado != 200, "la clave anterior sigue sirviendo"
        u["email"] = nuevo
        abrir_menu(q, fila(q, nuevo))
        q.locator("[mat-menu-item]", has_text="Desactivar cuenta").click()
        confirmar(q, "Sí, desactivar")
        expect(fila(q, u["email"])).to_contain_text("Inactiva")
        assert sa.ok("GET", f"/api/user/{u['id']}")["accountActive"] is False
        foco_en_pantalla(q)

    with c.caso("USR-06", "Cancelar una confirmación abierta desde «⋮» devuelve el foco a ese botón"):
        de = fila(p, usuarios["USER"]["email"])
        for salida in ("Cancelar", "Escape"):
            abrir_menu(p, de)
            p.locator("[mat-menu-item]", has_text="Desactivar cuenta").click()
            expect(dialogo(p)).to_contain_text("¿Desactivar la cuenta?")
            if salida == "Escape":
                p.keyboard.press("Escape")
            else:
                dialogo(p).get_by_role("button", name="Cancelar", exact=True).click()
            expect(p.locator("mat-dialog-container")).to_have_count(0)
            expect(de.locator(".row-action--icon")).to_be_focused()
        assert sa.ok("GET", f"/api/user/{usuarios['USER']['id']}")["accountActive"] is True

    with c.caso("USR-07", "La lista no muestra el organismo: el backend no lo informa"):
        expect(p.get_by_role("columnheader", name="Rol")).to_be_visible()
        assert p.get_by_role("columnheader", name="Organismo").count() == 0

    with c.caso("USR-05", "SUPERADMIN sí gestiona una cuenta privilegiada, salvo su contraseña"):
        u = usuarios["ADMIN_BACKOFFICE"]
        opciones = abrir_menu(p, fila(p, u["email"]))
        assert opciones == ["Cambiar email", "Desactivar cuenta"], opciones
        p.locator("[mat-menu-item]", has_text="Desactivar cuenta").click()
        confirmar(p, "Sí, desactivar")
        expect(fila(p, u["email"])).to_contain_text("Inactiva")
        assert sa.ok("GET", f"/api/user/{u['id']}")["accountActive"] is False


def main() -> None:
    with Corrida("03_adopciones_y_usuarios") as c:
        sa = Api(SUPERADMIN)
        casos_adopciones(c, sa, Api(ADMIN_ORGANISMO))
        casos_usuarios(c, sa, Api(ADMIN_BACKOFFICE))
    c.terminar()


if __name__ == "__main__":
    main()
