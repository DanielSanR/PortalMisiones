"""Tramo 1 · Fichas por localidad: rechazo, estado final, historial y unicidad.

    py -3.12 e2e/tramos/01_fichas.py

Prepara por API una plantilla, sus adopciones en dos organismos y un AGENT; después opera la UI y confirma por API.
"""
import re
from datetime import datetime, timedelta

from playwright.sync_api import Page, expect

from comun import (
    ADMIN_ORGANISMO, ARGENTINA, ORGANISMO_SILICON, ORGANISMO_VICE, ROL_AGENT, SUPERADMIN, Api, Corrida, accion, adoptar, confirmar,
    contenido, crear_ficha, crear_plantilla, crear_usuario, cuerpo_ficha, dialogo, elegir_opcion, hora_local, ir,
    plano,
)

FICHAS = "/api/organism-procedure-location"
DETALLE = "/dashboard/tramites/fichas/detalle"
EDITAR = "/dashboard/tramites/fichas/editar"
MOTIVO = "Faltan los costos.\nRevisá también la dirección."


def ficha_api(api: Api, ficha_id: str) -> dict:
    return api.ok("GET", f"{FICHAS}/{ficha_id}")


def transicion(api: Api, ficha_id: str, *pasos: str) -> None:
    for paso in pasos:
        api.ok("POST", f"{FICHAS}/{ficha_id}/{paso}")


def estado_visible(p: Page, texto: str) -> None:
    expect(p.locator("header.detail-header app-estado-badge")).to_have_text(re.compile(rf"^\s*{texto}\s*$"))


def historial(p: Page) -> list[str]:
    """[«Versión 2 En revisión», …] tal como se ven."""
    filas = p.locator("app-historial-versiones li")
    expect(filas.first).to_be_visible()
    return [
        plano(f"{f.locator('.historial-versiones__numero').inner_text()} {f.locator('.historial-versiones__estado').inner_text()}")
        for f in filas.all()
    ]


def guardar_ficha(p: Page) -> None:
    p.locator("app-form-actions button[type=submit]").click()


def buscar_en_lista(p: Page, texto: str) -> None:
    """La lista pagina en el cliente: sin buscar, la ficha puede no estar en la primera página."""
    p.locator(".list-search__input").fill(texto)


def crear_punto(api: Api, ficha_id: str) -> tuple[int, dict]:
    return api.pedir("POST", "/api/attention-point", {
        "organismProcedureLocationId": ficha_id, "name": "Sede", "address": "Calle 1", "latitude": -27.36,
        "longitude": -55.89, "active": True})


def abrir_alta(p: Page, adopcion_id: str) -> None:
    ir(p, f"/dashboard/tramites/fichas/nueva?adopcion={adopcion_id}")
    expect(p.locator("#slug")).to_be_visible()


def main() -> None:
    with Corrida("01_fichas") as c:
        sa, ao = Api(SUPERADMIN), Api(ADMIN_ORGANISMO)
        s = c.id
        titulo = f"Obtener el carnet de prueba {s}"
        plantilla = crear_plantilla(sa, titulo, f"carnet-{s}")
        adopcion = adoptar(ao, plantilla["id"], ORGANISMO_SILICON)["id"]
        adopcion_vice = adoptar(sa, plantilla["id"], ORGANISMO_VICE)["id"]
        loc = ao.ok("GET", "/api/location")
        l1, l2, l3, l4, l5, l6 = loc[:6]
        correo_agente = f"agente.{s}@silicon.gov.ar"
        crear_usuario(sa, correo_agente, ROL_AGENT, ORGANISMO_SILICON, "Agente")

        f1 = crear_ficha(ao, adopcion, l1["id"], f"carnet-{s}-uno")["id"]
        p = c.pagina(ADMIN_ORGANISMO)

        with c.caso("FICHA-01", "Enviar a revisión desde el detalle"):
            ir(p, f"{DETALLE}/{f1}")
            estado_visible(p, "Borrador")
            accion(p, "Enviar a revisión").click()
            texto = confirmar(p, "Sí, enviar")
            assert "la publique o la rechace" in texto, texto
            estado_visible(p, "En revisión")
            expect(accion(p, "Publicar")).to_be_visible()
            expect(accion(p, "Rechazar")).to_be_visible()
            assert ficha_api(ao, f1)["publicationStatus"] == "EN_REVISION"

        with c.caso("FICHA-02", "Rechazar exige un motivo: ni vacío ni solo espacios"):
            accion(p, "Rechazar").click()
            d = dialogo(p)
            for valor in ("", "   \n  "):
                d.locator("#motivo").fill(valor)
                d.get_by_role("button", name="Rechazar ficha", exact=True).click()
                expect(d.locator("mat-error")).to_contain_text("Escribí el motivo del rechazo")
            assert ficha_api(ao, f1)["publicationStatus"] == "EN_REVISION"

        with c.caso("FICHA-03", "Rechazar con motivo: el detalle lo muestra y recibe el foco"):
            d = dialogo(p)
            d.locator("#motivo").fill(MOTIVO)
            d.get_by_role("button", name="Rechazar ficha", exact=True).click()
            expect(p.locator("mat-dialog-container")).to_have_count(0)
            estado_visible(p, "Rechazado")
            aviso = p.locator("[data-aviso=rechazada]")
            expect(aviso).to_contain_text("Faltan los costos.")
            expect(aviso).to_be_focused()
            expect(accion(p, "Enviar a revisión")).to_be_visible()
            expect(accion(p, "Publicar")).to_have_count(0)
            f = ficha_api(ao, f1)
            assert (f["publicationStatus"], f["rejectionReason"]) == ("RECHAZADO", MOTIVO), f

        with c.caso("FICHA-04", "Editar una rechazada muestra el motivo y la deja RECHAZADA"):
            ir(p, f"{EDITAR}/{f1}")
            expect(p.locator("[data-aviso=rechazada]")).to_contain_text("Faltan los costos.")
            p.locator("#costos").fill("$ 1.000")
            guardar_ficha(p)
            p.wait_for_url(f"**{DETALLE}/{f1}")
            estado_visible(p, "Rechazado")
            f = ficha_api(ao, f1)
            assert (f["publicationStatus"], f["costs"]) == ("RECHAZADO", "$ 1.000"), f

        with c.caso("FICHA-05", "Reenviar a revisión: el motivo deja de mostrarse"):
            accion(p, "Enviar a revisión").click()
            confirmar(p, "Sí, enviar")
            estado_visible(p, "En revisión")
            expect(p.locator("[data-aviso=rechazada]")).to_have_count(0)
            assert ficha_api(ao, f1)["publicationStatus"] == "EN_REVISION"

        with c.caso("FICHA-06", "Publicar: tampoco muestra el motivo viejo, aunque la API lo conserve"):
            accion(p, "Publicar").click()
            confirmar(p, "Sí, publicar")
            estado_visible(p, "Publicado")
            p.reload()
            estado_visible(p, "Publicado")
            expect(p.locator("[data-aviso=rechazada]")).to_have_count(0)
            f = ficha_api(ao, f1)
            assert (f["publicationStatus"], f["rejectionReason"]) == ("PUBLICADO", MOTIVO), f

        with c.caso("FICHA-07", "Despublicar es final: sin «Republicar» y con la salida explicada"):
            accion(p, "Despublicar").click()
            texto = confirmar(p, "Sí, despublicar")
            assert "no se puede volver a publicar" in texto, texto
            estado_visible(p, "Despublicado")
            for nombre in ("Republicar", "Publicar", "Enviar a revisión", "Rechazar"):
                expect(accion(p, nombre)).to_have_count(0)
            expect(p.locator(".fichadet-ayuda")).to_contain_text("desactivá esta ficha y creá otra")
            assert ficha_api(ao, f1)["publicationStatus"] == "DESPUBLICADO"
            estado, res = ao.pedir("POST", f"{FICHAS}/{f1}/publish")
            assert (estado, res.get("code")) == (409, 4077), res

        with c.caso("FICHA-08", "Historial: una versión por cambio, la más nueva primero, con fecha y motivo"):
            esperado = ["Versión 7 Despublicado", "Versión 6 Publicado", "Versión 5 En revisión", "Versión 4 Rechazado",
                        "Versión 3 Rechazado", "Versión 2 En revisión", "Versión 1 Borrador"]
            # El historial se relee después de la transición: se espera la última versión antes de leerlo.
            expect(p.locator("app-historial-versiones li").first).to_have_attribute("data-version", "7")
            assert historial(p) == esperado, historial(p)
            # El servidor fecha en UTC; la pantalla muestra la hora de Argentina, la misma que marca ahora el reloj.
            versiones = ao.ok("GET", f"{FICHAS}/{f1}/versions")
            fechas = [plano(t) for t in p.locator(".historial-versiones__fecha").all_inner_texts()]
            assert fechas == [hora_local(v["createdAt"]) for v in reversed(versiones)], fechas
            atraso = datetime.now(ARGENTINA).replace(tzinfo=None) - datetime.strptime(fechas[0], "%d/%m/%Y %H:%M")
            assert timedelta(0) <= atraso < timedelta(minutes=5), f"muestra {fechas[0]}: {atraso} respecto de ahora"
            expect(p.locator("li[data-version='3']")).to_contain_text("Faltan los costos.")
            expect(p.locator("li[data-version='5'] .historial-versiones__motivo")).to_have_count(0)
            assert [v["versionNumber"] for v in versiones] == list(range(1, 8)), versiones

        estado, res = crear_punto(ao, f1)  # para FICHA-10: con la ficha desactivada ya no se puede
        assert estado in (200, 201), res
        punto = res["data"]["id"]

        with c.caso("FICHA-09", "Desactivar suma una versión y libera la localidad"):
            contenido(p).get_by_role("button", name="Desactivar", exact=True).click()
            texto = confirmar(p, "Sí, desactivar")
            assert "La localidad queda libre" in texto, texto
            expect(p.locator("header.detail-header")).to_contain_text("Desactivada")
            expect(p.locator(".fichadet-ayuda")).to_contain_text("creá otra ficha")
            expect(p.locator("app-historial-versiones li")).to_have_count(8)
            assert historial(p)[0] == "Versión 8 Despublicado Desactivada", historial(p)[0]
            f = ficha_api(ao, f1)
            assert (f["active"], f["currentVersionNumber"]) == (False, 8), f
            expect(p.locator("header.detail-header .detail-header__title")).to_be_focused()

        with c.caso("FICHA-10", "Ficha desactivada: no se le pueden agregar ni editar puntos de atención"):
            agregar = p.get_by_role("button", name="Agregar punto de atención")
            editar = p.locator(f"[data-punto-id='{punto}'] .row-action:not(.row-action--icon)")
            for boton in (agregar, editar):
                expect(boton).to_have_attribute("aria-disabled", "true")
                boton.click(force=True)  # `aria-disabled`: se puede pulsar, pero no abre nada
                # El diálogo se baja en diferido: sin esta espera, "no hay diálogo" se cumple antes de que pueda abrirse.
                p.wait_for_timeout(1500)
                assert p.locator("mat-dialog-container").count() == 0, "se abrió el formulario del punto"
            estado, res = crear_punto(ao, f1)
            assert (estado, res.get("code")) == (409, 4077), res

        with c.caso("FICHA-11", "Si la desactivan mientras se carga un punto, el rechazo tiene texto propio"):
            f5 = crear_ficha(ao, adopcion, l5["id"], f"carnet-{s}-cinco")["id"]
            ir(p, f"{DETALLE}/{f5}")
            p.get_by_role("button", name="Agregar punto de atención").click()
            d = dialogo(p)
            d.locator("#nombre").fill("Sede central")
            d.locator("#direccion").fill("Calle 1")
            d.locator("#latitud").fill("-27.36")
            d.locator("#longitud").fill("-55.89")
            ao.ok("DELETE", f"{FICHAS}/{f5}")
            d.locator("button[type=submit]").click()
            expect(d.locator(".dialogo-formulario__error")).to_contain_text("La ficha está desactivada")
            assert not ao.ok("GET", f"/api/attention-point?organismProcedureLocationId={f5}")

        with c.caso("FICHA-12", "Crear otra ficha en la localidad que liberó la desactivada, con el mismo slug"):
            abrir_alta(p, adopcion)
            elegir_opcion(p, "localidad", l1["name"])
            p.locator("#slug").fill(f"carnet-{s}-uno")
            guardar_ficha(p)
            p.wait_for_url(re.compile(rf".*{DETALLE}/(?!{f1})[0-9a-f-]+$"))
            estado_visible(p, "Borrador")
            nueva = ficha_api(ao, p.url.rsplit("/", 1)[1])
            assert (nueva["locationId"], nueva["slug"], nueva["active"]) == (l1["id"], f"carnet-{s}-uno", True), nueva

        with c.caso("FICHA-13", "Localidad con ficha activa: no se ofrece en el alta, y sí si se crea desactivada"):
            abrir_alta(p, adopcion)
            p.locator("#localidad").click()
            opcion = p.get_by_role("option", name=l1["name"]).first
            expect(opcion).to_have_attribute("aria-disabled", "true")
            expect(opcion).to_contain_text("ya tiene ficha")
            p.keyboard.press("Escape")
            p.locator("mat-slide-toggle button").click()
            elegir_opcion(p, "localidad", l1["name"])
            p.locator("#slug").fill(f"carnet-{s}-inactiva")
            guardar_ficha(p)
            p.wait_for_url(re.compile(rf".*{DETALLE}/[0-9a-f-]+$"))
            f = ficha_api(ao, p.url.rsplit("/", 1)[1])
            assert (f["locationId"], f["active"]) == (l1["id"], False), f

        with c.caso("FICHA-14", "Duplicado de localidad (4072) que el formulario no pudo ver: banner con texto propio"):
            abrir_alta(p, adopcion)
            elegir_opcion(p, "localidad", l2["name"])
            p.locator("#slug").fill(f"carnet-{s}-dos-b")
            crear_ficha(ao, adopcion, l2["id"], f"carnet-{s}-dos")
            guardar_ficha(p)
            expect(p.locator(".form-error-banner")).to_contain_text("Esa localidad ya tiene otra ficha activa de este trámite")
            expect(p.locator(".form-error-banner")).not_to_contain_text("identificador")
            estado, res = ao.pedir("POST", FICHAS, cuerpo_ficha(adopcion, l2["id"], f"carnet-{s}-dos-b"))
            assert (estado, res.get("code")) == (409, 4072), res

        with c.caso("FICHA-15", "Slug de una ficha de otro organismo (4072): se marca el campo y se puede corregir"):
            crear_ficha(sa, adopcion_vice, l3["id"], f"carnet-{s}-ajeno")
            abrir_alta(p, adopcion)
            elegir_opcion(p, "localidad", l3["name"])
            p.locator("#slug").fill(f"carnet-{s}-ajeno")
            guardar_ficha(p)
            campo = p.locator(".form-field").filter(has=p.locator("#slug"))
            expect(campo.locator("mat-error")).to_contain_text("puede ser de otro organismo")
            p.locator("#slug").fill(f"carnet-{s}-propio")
            guardar_ficha(p)
            p.wait_for_url(re.compile(rf".*{DETALLE}/[0-9a-f-]+$"))
            assert ficha_api(ao, p.url.rsplit("/", 1)[1])["slug"] == f"carnet-{s}-propio"

        with c.caso("FICHA-16", "Reactivar una ficha cuya localidad ya se ocupó no se puede guardar"):
            ir(p, f"{EDITAR}/{f1}")
            expect(p.locator("[data-aviso=despublicada]")).to_contain_text("creá otra ficha")
            p.get_by_role("switch", name="Ficha activa").click()
            expect(p.locator("#fichaform-activa-ayuda")).to_contain_text("ya tiene otra ficha activa")
            escrituras: list[str] = []
            p.on("request", lambda r: escrituras.append(f"{r.method} {r.url}") if r.method != "GET" and FICHAS in r.url else None)
            guardar_ficha(p)
            expect(p.locator(".form-error-banner")).to_be_visible()
            p.wait_for_timeout(1000)
            assert not escrituras, escrituras
            expect(p).to_have_url(re.compile(rf"{EDITAR}/{f1}"))
            assert ficha_api(ao, f1)["active"] is False

        f4 = crear_ficha(ao, adopcion, l4["id"], f"carnet-{s}-cuatro")["id"]
        transicion(ao, f4, "submit-review")

        with c.caso("FICHA-17", "Sin PUBLISH_VARIANT (AGENT) no se ofrece Publicar ni Rechazar, y la API lo impide"):
            agente = Api(correo_agente)
            pa = c.pagina(correo_agente)
            ir(pa, f"{DETALLE}/{f4}")
            estado_visible(pa, "En revisión")
            expect(pa.locator(".admin-layout__header-actions a", has_text="Editar")).to_be_visible()
            expect(accion(pa, "Rechazar")).to_have_count(0)
            expect(accion(pa, "Publicar")).to_have_count(0)
            assert len(historial(pa)) == 2
            estado, _ = agente.pedir("POST", f"{FICHAS}/{f4}/reject", {"reason": "x"})
            assert estado == 403, estado

        with c.caso("FICHA-18", "Rechazar desde el menú de la lista, filtrar por Rechazado y ver el motivo como AGENT"):
            ir(p, "/dashboard/tramites/fichas?tab=revision")
            buscar_en_lista(p, titulo)
            fila = p.locator("tr", has_text=l4["name"]).filter(has_text=titulo)
            fila.locator(".row-action--icon").click()
            p.get_by_role("menuitem", name=re.compile("^Rechazar:")).click()
            d = dialogo(p)
            d.locator("#motivo").fill("Falta la URL")
            d.get_by_role("button", name="Rechazar ficha", exact=True).click()
            expect(p.locator("mat-dialog-container")).to_have_count(0)
            expect(fila).to_have_count(0)
            expect(p.locator(".list-search__input")).to_be_focused()  # la fila salió de la bandeja y no queda otra
            ir(p, "/dashboard/tramites/fichas")
            buscar_en_lista(p, titulo)
            p.get_by_role("combobox", name="Filtrar por estado").click()
            p.get_by_role("option", name="Rechazado", exact=True).click()
            expect(fila.locator("app-estado-badge")).to_contain_text("Rechazado")
            expect(p.locator("app-estado-badge", has_text="Publicado")).to_have_count(0)
            f = ficha_api(ao, f4)
            assert (f["publicationStatus"], f["rejectionReason"]) == ("RECHAZADO", "Falta la URL"), f
            pa.reload()
            expect(pa.locator("[data-aviso=rechazada]")).to_contain_text("Falta la URL")
            expect(accion(pa, "Enviar a revisión")).to_be_visible()

        with c.caso("FICHA-19", "Enviar a revisión desde «Todas»: la fila sigue en la lista y conserva el foco"):
            ir(p, "/dashboard/tramites/fichas")
            buscar_en_lista(p, titulo)
            fila.locator(".row-action--icon").click()
            p.get_by_role("menuitem", name=re.compile("^Enviar a revisión:")).click()
            confirmar(p, "Sí, enviar")
            expect(fila.locator("app-estado-badge")).to_contain_text("En revisión")
            expect(fila.locator(":focus")).to_have_count(1)

        with c.caso("FICHA-20", "Figura publicada pero desactivada: «Guardar y despublicar» la deja DESPUBLICADA"):
            slug = f"carnet-{s}-seis"
            f6 = crear_ficha(ao, adopcion, l6["id"], slug)["id"]
            transicion(ao, f6, "submit-review", "publish")
            ao.ok("PUT", f"{FICHAS}/{f6}", cuerpo_ficha(adopcion, l6["id"], slug, active=False))
            antes = ficha_api(ao, f6)
            assert (antes["publicationStatus"], antes["active"]) == ("PUBLICADO", False), antes
            ir(p, f"{EDITAR}/{f6}")
            expect(p.locator("[data-aviso=se-despublica]")).to_contain_text("se va a despublicar")
            boton = p.locator("app-form-actions button[type=submit]")
            expect(boton).to_have_text(re.compile(r"^\s*Guardar y despublicar\s*$"))
            boton.click()
            p.wait_for_url(f"**{DETALLE}/{f6}")
            estado_visible(p, "Despublicado")
            expect(p.locator("header.detail-header")).to_contain_text("Desactivada")
            f = ficha_api(ao, f6)
            assert (f["publicationStatus"], f["active"]) == ("DESPUBLICADO", False), f
            # El guardado y la despublicación: una versión cada uno.
            assert f["currentVersionNumber"] == antes["currentVersionNumber"] + 2, f
            assert len(ao.ok("GET", f"{FICHAS}/{f6}/versions")) == f["currentVersionNumber"]

    c.terminar()


if __name__ == "__main__":
    main()
