"""Asignación de plantillas, tramo A · Quién puede editar un trámite del organismo y qué pasa sin una asignación vigente.

    py -3.12 e2e/tramos/07_permisos_adopcion.py

Prepara por API un trámite vigente, uno vencido con su asignación vencida y uno con la asignación revocada; después opera la UI
como SUPERADMIN, ADMIN_ORGANIZATION y AGENT, y confirma por API.
"""
import re

from playwright.sync_api import Locator, Page, expect

from comun import (
    ADMIN_ORGANISMO, ORGANISMO_SILICON, ROL_AGENT, SUPERADMIN, Api, Corrida, accion, adoptar, asignar, buscar_en_lista, contenido, crear_ficha,
    crear_plantilla, crear_usuario, cuerpo_asignacion, dialogo, ir, plano,
)

ADOPCIONES = "/api/organism-procedure"
ASIGNACIONES = "/api/procedure-template-assignment"
FICHAS = "/api/organism-procedure-location"
LISTA = "/dashboard/tramites/adopciones"
DETALLE = f"{LISTA}/detalle"
VENCIMIENTO = "2026-02-01T00:00:00"
SIN_ASIGNACION = "Primero ajustá esa asignación y después volvé a guardar"
BLOQUEO = "No se puede publicar porque el trámite del organismo ya venció."
UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")


def cuerpo_adopcion(plantilla_id: str, **cambios) -> dict:
    return {"procedureTemplateId": plantilla_id, "organismId": ORGANISMO_SILICON, "enabled": True,
            "effectiveFrom": "2026-01-01T00:00:00", "effectiveTo": None, **cambios}


def vencer(sa: Api, adopcion: dict) -> None:
    sa.ok("PUT", f"{ADOPCIONES}/{adopcion['id']}", cuerpo_adopcion(adopcion["procedureTemplateId"], effectiveTo=VENCIMIENTO))


def fila(p: Page, *textos: str) -> Locator:
    filas = contenido(p).locator("tbody tr")
    for texto in textos:
        filas = filas.filter(has_text=texto)
    return filas


def buscar(p: Page, texto: str) -> None:
    expect(contenido(p).locator("tbody tr").first).to_be_visible()
    buscar_en_lista(p, texto)


def abrir_menu(p: Page, de: Locator) -> Locator:
    de.locator(".row-action--icon").click()
    items = p.locator("[mat-menu-item]")
    expect(items.first).to_be_visible()
    return items


def no_hace_nada(p: Page, boton: Locator) -> None:
    """Está a la vista con `aria-disabled`, y pulsarlo no abre la confirmación."""
    expect(boton).to_have_attribute("aria-disabled", "true")
    boton.click(force=True)
    p.wait_for_timeout(1500)  # el diálogo se baja en diferido: antes de eso "no hay diálogo" siempre es cierto
    assert p.locator("mat-dialog-container").count() == 0, "se abrió la confirmación"


def motivo_de(boton: Locator) -> str:
    """Lo que un lector de pantalla anuncia como motivo (`aria-describedby`)."""
    return plano(boton.evaluate(
        "b => (b.getAttribute('aria-describedby') || '').split(' ').map(i => document.getElementById(i)?.textContent || '').join(' ')"))


def error_al_guardar(p: Page) -> str:
    p.get_by_role("button", name="Guardar cambios").click()
    banner = p.locator("app-form-error-banner")
    expect(banner).to_contain_text(SIN_ASIGNACION)
    return plano(banner.inner_text())


def enlace_en_lista(p: Page, adopcion_id: str) -> Locator:
    """El enlace de la fila, buscado página por página: sin título no hay texto propio por el cual filtrar."""
    ir(p, LISTA)
    enlace = p.locator(f"a.adoplist-plantilla[href$='{adopcion_id}']")
    expect(fila(p).first).to_be_visible()
    siguiente = p.get_by_role("button", name="Página siguiente")
    while enlace.count() == 0 and siguiente.count() and siguiente.get_attribute("aria-disabled") != "true":
        siguiente.click()
        p.wait_for_timeout(200)
    expect(enlace).to_be_visible()
    return enlace


def solo_lectura(p: Page, adopcion: dict, titulo: str | None) -> None:
    """Lista y detalle de un trámite vigente, para quien no puede editarlo. `titulo` en `None`: no puede leer la plantilla."""
    enlace = enlace_en_lista(p, adopcion["id"])
    expect(enlace).to_have_text(re.compile(rf"^\s*{titulo or 'No disponible'}\s*$"))
    de = contenido(p).locator("tbody tr").filter(has=enlace)
    expect(de.locator("app-row-actions button")).to_have_count(1)  # "Ver detalle": las acciones ya se dibujaron
    assert de.locator(".row-action--icon").count() == 0, "la fila ofrece acciones"
    enlace.click()
    p.wait_for_url(f"**{DETALLE}/{adopcion['id']}")
    expect(p.locator("app-membrete")).to_contain_text(titulo or "Trámite sin nombre disponible")
    expect(p.locator(".fichasadop-item")).to_have_count(1)  # la última sección en llegar: la pantalla está completa
    assert p.locator("app-dynamic-form").count() == 0, "muestra el formulario de vigencia"
    assert accion(p, "Deshabilitar").count() == 0, "ofrece deshabilitar"


def casos(c: Corrida, sa: Api, ao: Api) -> None:
    s = c.id
    loc = sa.ok("GET", "/api/location")
    titulos = {k: f"{verbo} el registro {s}" for k, verbo in
               {"vigente": "Obtener", "vencida": "Renovar", "revocada": "Solicitar", "carrera": "Actualizar",
                "futura": "Tramitar", "reemplazada": "Pedir"}.items()}
    tramites = {k: adoptar(ao, crear_plantilla(sa, t, f"perm-{s}-{k}")["id"], ORGANISMO_SILICON) for k, t in titulos.items()}
    fichas = {k: crear_ficha(ao, tramites[k]["id"], loc[0]["id"], f"perm-{s}-{k}-f")["id"] for k in ("vigente", "vencida", "carrera")}
    for k in ("vencida", "carrera"):
        ao.ok("POST", f"{FICHAS}/{fichas[k]}/submit-review")
    vencida, revocada = tramites["vencida"], tramites["revocada"]
    vencer(sa, vencida)
    sa.ok("PUT", f"{ASIGNACIONES}/{vencida['assignmentId']}",
          cuerpo_asignacion(vencida["procedureTemplateId"], ORGANISMO_SILICON, effectiveTo=VENCIMIENTO))
    sa.ok("DELETE", f"{ASIGNACIONES}/{revocada['assignmentId']}")
    correo = f"agente.perm.{s}@silicon.gov.ar"
    crear_usuario(sa, correo, ROL_AGENT, ORGANISMO_SILICON, "Agente")
    agente = Api(correo)

    p = c.pagina(SUPERADMIN)

    with c.caso("PERM-01", "SUPERADMIN edita y deshabilita: lista con menú, detalle con formulario y botón"):
        ir(p, LISTA)
        buscar(p, titulos["vigente"])
        items = abrir_menu(p, fila(p, titulos["vigente"]))
        assert [plano(t) for t in items.all_inner_texts()] == ["Deshabilitar"], items.all_inner_texts()
        p.keyboard.press("Escape")
        fila(p, titulos["vigente"]).locator("a.adoplist-plantilla").click()
        expect(p.locator("#adopdet-editar")).to_have_text("Vigencia")
        expect(p.locator("#vigenteHasta")).to_be_visible()
        expect(accion(p, "Deshabilitar")).to_be_visible()

    q, r = c.pagina(ADMIN_ORGANISMO), c.pagina(correo)
    # AGENT en el seed no tiene `READ_PROCEDURE` (ve el trámite sin título) ni `DELETE_ADOPTION` (403 genérico, antes del servicio).
    for caso_id, rol, pagina, api, titulo, al_borrar in (("PERM-02", "ADMIN_ORGANIZATION", q, ao, titulos["vigente"], 4029),
                                                         ("PERM-03", "AGENT", r, agente, None, 403)):
        with c.caso(caso_id, f"{rol} ve el trámite sin acciones de edición, y la API lo rechaza con 403"):
            vigente = tramites["vigente"]
            solo_lectura(pagina, vigente, titulo)
            antes = sa.ok("GET", f"{ADOPCIONES}/{vigente['id']}")
            for metodo, codigo, cuerpo in (("PUT", 4029, cuerpo_adopcion(vigente["procedureTemplateId"], effectiveTo="2030-01-01T00:00:00")),
                                           ("DELETE", al_borrar, None)):
                estado, res = api.pedir(metodo, f"{ADOPCIONES}/{vigente['id']}", cuerpo)
                assert (estado, res.get("code")) == (403, codigo), (metodo, estado, res)
            assert sa.ok("GET", f"{ADOPCIONES}/{vigente['id']}") == antes

    with c.caso("PERM-04", "Extender un trámite vencido con la asignación vencida: dice que primero hay que ajustarla"):
        ir(p, f"{DETALLE}/{vencida['id']}")
        p.locator("#vigenteHasta").fill("31/12/2030")
        p.locator("#vigenteHasta").press("Tab")
        texto = error_al_guardar(p)
        assert not UUID.search(texto) and "ProcedureTemplate" not in texto, texto
        assert sa.ok("GET", f"{ADOPCIONES}/{vencida['id']}")["effectiveTo"] == VENCIMIENTO

    with c.caso("PERM-05", "Rehabilitar con la asignación revocada: mismo aviso, y sigue deshabilitado"):
        ir(p, f"{DETALLE}/{revocada['id']}")
        expect(p.locator("#adopdet-editar")).to_have_text("Vigencia y estado")
        p.locator("app-dynamic-form mat-slide-toggle button").click()
        error_al_guardar(p)
        assert sa.ok("GET", f"{ADOPCIONES}/{revocada['id']}")["enabled"] is False

    with c.caso("PERM-06", "Publicar con el trámite vencido: no disponible y con motivo, en la lista y en el detalle"):
        ir(p, "/dashboard/tramites/fichas")
        buscar(p, titulos["vencida"])
        publicar = abrir_menu(p, fila(p, titulos["vencida"])).filter(has_text="Publicar")
        assert BLOQUEO in motivo_de(publicar), motivo_de(publicar)
        no_hace_nada(p, publicar)
        ir(p, f"/dashboard/tramites/fichas/detalle/{fichas['vencida']}")
        assert BLOQUEO in motivo_de(accion(p, "Publicar")), motivo_de(accion(p, "Publicar"))
        expect(p.locator(".fichadet-ayuda")).to_contain_text(BLOQUEO)
        no_hace_nada(p, accion(p, "Publicar"))
        estado, res = sa.pedir("POST", f"{FICHAS}/{fichas['vencida']}/publish")
        assert (estado, res.get("code")) == (409, 4077), res

    with c.caso("PERM-07", "Con el trámite vencido sí se puede rechazar"):
        ir(p, f"/dashboard/tramites/fichas/detalle/{fichas['vencida']}")
        accion(p, "Rechazar").click()
        dialogo(p).locator("#motivo").fill("El trámite venció")
        dialogo(p).get_by_role("button", name="Rechazar ficha", exact=True).click()
        expect(p.locator("[data-aviso=rechazada]")).to_contain_text("El trámite venció")
        assert sa.ok("GET", f"{FICHAS}/{fichas['vencida']}")["publicationStatus"] == "RECHAZADO"

    with c.caso("PERM-08", "Si el trámite vence con la ficha abierta, el 409 nombra la vigencia y no se publica"):
        ir(p, f"/dashboard/tramites/fichas/detalle/{fichas['carrera']}")
        boton = accion(p, "Publicar")
        expect(boton).to_be_visible()
        assert boton.get_attribute("aria-disabled") != "true", "vigente y ya bloqueada"
        vencer(sa, tramites["carrera"])
        boton.click()
        dialogo(p).get_by_role("button", name="Sí, publicar", exact=True).click()
        error = dialogo(p).locator("[role=alert]")
        expect(error).to_contain_text("La ficha no se publicó: puede que el trámite del organismo no esté vigente")
        assert sa.ok("GET", f"{FICHAS}/{fichas['carrera']}")["publicationStatus"] == "EN_REVISION"

    with c.caso("PERM-09", "El organismo ve su trámite aunque no pueda leer la plantilla: sin título, sin id y sin error"):
        estado, res = ao.pedir("GET", f"/api/procedure-template/{vencida['procedureTemplateId']}")
        assert (estado, res.get("code")) == (404, 4073), res
        enlace = enlace_en_lista(q, vencida["id"])
        expect(enlace).to_have_text(re.compile(r"^\s*No disponible\s*$"))
        assert not UUID.search(plano(contenido(q).inner_text())), "la lista muestra un id"
        buscar(q, titulos["vigente"])
        expect(fila(q, titulos["vigente"])).to_have_count(1)  # control: el que sí puede leer tiene su título
        ir(q, f"{DETALLE}/{vencida['id']}")
        membrete = q.locator("app-membrete")
        expect(membrete).to_contain_text("Trámite sin nombre disponible")
        expect(membrete).to_contain_text("Vencid")
        expect(q.locator(".fichasadop-item")).to_have_count(1)
        texto = plano(contenido(q).inner_text())
        assert not UUID.search(texto), texto
        assert "Ver plantilla" not in texto, texto
        assert q.locator("mat-dialog-container").count() == 0, "se abrió el diálogo de error"
        ir(q, f"{DETALLE}/{tramites['vigente']['id']}")
        expect(q.get_by_role("link", name="Ver plantilla")).to_be_visible()

    with c.caso("PERM-10", "Con una asignación vigente y otra futura, editar guarda y conserva la asignación propia"):
        propia = tramites["futura"]
        plantilla = propia["procedureTemplateId"]
        sa.ok("PUT", f"{ASIGNACIONES}/{propia['assignmentId']}",
              cuerpo_asignacion(plantilla, ORGANISMO_SILICON, effectiveTo="2030-01-01T00:00:00"))
        sa.ok("POST", ASIGNACIONES, cuerpo_asignacion(plantilla, ORGANISMO_SILICON, effectiveFrom="2030-01-01T00:00:00"))
        ir(p, f"{DETALLE}/{propia['id']}")
        p.locator("#vigenteHasta").fill("31/12/2028")
        p.locator("#vigenteHasta").press("Tab")
        p.get_by_role("button", name="Guardar cambios").click()
        expect(p.locator("mat-snack-bar-container")).to_contain_text("Cambios guardados")
        guardada = sa.ok("GET", f"{ADOPCIONES}/{propia['id']}")
        assert (guardada["assignmentId"], guardada["effectiveTo"][:10]) == (propia["assignmentId"], "2028-12-31"), guardada

    with c.caso("PERM-11", "Con la asignación propia revocada y otra nueva vigente, rehabilitar no lo vincula a la nueva"):
        vieja = tramites["reemplazada"]
        sa.ok("DELETE", f"{ASIGNACIONES}/{vieja['assignmentId']}")
        nueva = asignar(vieja["procedureTemplateId"], ORGANISMO_SILICON)
        ir(p, f"{DETALLE}/{vieja['id']}")
        p.locator("app-dynamic-form mat-slide-toggle button").click()
        texto = error_al_guardar(p)
        assert "si el organismo tiene una asignación nueva de la plantilla, que la adopte" in texto, texto
        actual = sa.ok("GET", f"{ADOPCIONES}/{vieja['id']}")
        assert (actual["assignmentId"], actual["enabled"]) == (vieja["assignmentId"], False), actual
        assert sa.ok("GET", f"{ASIGNACIONES}/{nueva['id']}")["adoptionStatus"] == "PENDIENTE"


def main() -> None:
    with Corrida("07_permisos_adopcion") as c:
        casos(c, Api(SUPERADMIN), Api(ADMIN_ORGANISMO))
    c.terminar()


if __name__ == "__main__":
    main()
