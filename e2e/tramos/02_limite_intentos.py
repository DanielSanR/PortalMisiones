"""Tramo 2: límite de intentos (429) en el login y en "Recuperar contraseña".

El backend admite por minuto 5 logins y 3 pedidos de recuperación por correo. Se usan correos inventados por corrida:
una contraseña mala sobre una cuenta del seed la bloquearía (`4015`). Uso: py -3.12 e2e/tramos/02_limite_intentos.py
"""
from comun import FRONT, SUPERADMIN, Corrida, Page, expect, ir, login_ui, plano


def enviar(p: Page, endpoint: str):
    """Envía el formulario y devuelve la respuesta real del backend (status y `Retry-After`)."""
    with p.expect_response(lambda r: endpoint in r.url and r.request.method == "POST") as info:
        p.locator("button.auth-submit").click()
    return info.value


def comprobar_aviso(p: Page, respuesta) -> int:
    """El aviso dice la espera que mandó el backend, en un `alert`, y no aparece el diálogo global."""
    assert respuesta.status == 429, respuesta.status
    espera = int(respuesta.headers["retry-after"])
    detalle = p.locator("[role=alert]").last
    expect(detalle).to_contain_text("Hubo demasiados intentos seguidos")
    texto = plano(detalle.inner_text())
    cuanto = "1 minuto" if espera == 60 else f"{espera} segundo"
    assert cuanto in texto, (espera, texto)
    assert "Too many" not in texto, texto
    # El diálogo global se baja en diferido: sin esta espera, "no hay diálogo" se cumple antes de que pueda abrirse.
    p.wait_for_timeout(1500)
    assert p.locator("mat-dialog-container").count() == 0, "se abrió el diálogo global"
    return espera


def main() -> None:
    with Corrida("02_limite_intentos") as c:
        inventado = f"nadie-{c.id}@example.com"
        login = c.pagina(None)
        recuperar = c.pagina(None)
        esperas: dict[str, int] = {}

        with c.caso("LIM-01", "Los primeros 5 intentos de login dan el error de credenciales, no el de límite"):
            ir(login, "/auth/login")
            login.locator("#email").fill(inventado)
            login.locator("#password").fill("ClaveIncorrecta1!")
            for intento in range(5):
                r = enviar(login, "/api/auth/login")
                assert r.status == 404, (intento, r.status)
            expect(login.locator("[role=alert]").last).to_contain_text("El email o la contraseña no son correctos")

        with c.caso("LIM-02", "El 6.º login avisa cuánto esperar, sin culpar a la contraseña"):
            esperas["login"] = comprobar_aviso(login, enviar(login, "/api/auth/login"))
            expect(login.locator("[role=alert]").last).not_to_contain_text("no son correctos")
            expect(login.locator("#email")).to_have_value(inventado)

        with c.caso("LIM-03", "El límite es por cuenta: otra persona entra igual"):
            login_ui(c.pagina(None), SUPERADMIN)

        with c.caso("LIM-04", "Recuperar contraseña: el 4.º pedido avisa cuánto esperar y conserva el correo"):
            for _ in range(3):
                recuperar.goto(f"{FRONT}/auth/forgot-password")
                recuperar.locator("#email").fill(inventado)
                r = enviar(recuperar, "/api/email/recovery")
                assert r.status == 200, r.status
                expect(recuperar.locator("[role=status]")).to_contain_text("te enviamos las instrucciones")
            ir(recuperar, "/auth/forgot-password")
            recuperar.locator("#email").fill(inventado)
            esperas["recuperar"] = comprobar_aviso(recuperar, enviar(recuperar, "/api/email/recovery"))
            expect(recuperar.locator("#email")).to_have_value(inventado)

        with c.caso("LIM-05", "Pasada la espera, el login vuelve a responder"):
            login.wait_for_timeout((esperas["login"] + 1) * 1000)
            assert enviar(login, "/api/auth/login").status == 404
            expect(login.locator("[role=alert]").last).to_contain_text("no son correctos")

    c.terminar()


if __name__ == "__main__":
    main()
