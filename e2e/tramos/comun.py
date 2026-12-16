"""Librería común de los e2e por tramo (Playwright sync, Firefox headless) contra el backend local en Docker.

Cada script arma una `Corrida`, prepara sus datos por API (`Api`), opera la UI (`Corrida.pagina`) y confirma el
cambio por API. Los datos llevan el sufijo de la corrida: se puede correr las veces que haga falta, sin limpiar.
Solo sirve contra una base descartable: se niega a correr si el backend no es local.
"""
from __future__ import annotations

import json
import os
import re
import sys
import time
import traceback
import urllib.error
import urllib.request
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import Locator, Page, expect, sync_playwright

sys.stdout.reconfigure(encoding="utf-8")

BACKEND = os.environ.get("E2E_BACKEND", "http://localhost:8081")
FRONT = os.environ.get("E2E_FRONT", "http://localhost:4200")
RESULTADOS = Path(__file__).resolve().parent / "resultados"


def _clave_del_seed() -> str:
    """La clave de las cuentas del seed: `E2E_CLAVE_SEED` o `e2e/backend-local/.env` (ignorado por git).

    No se escribe en el repo: las migraciones crean las mismas cuentas en todos los entornos.
    """
    archivo = Path(__file__).resolve().parents[1] / "backend-local" / ".env"
    valores = dict(
        linea.split("=", 1) for linea in (archivo.read_text(encoding="utf-8").splitlines() if archivo.exists() else [])
        if "=" in linea and not linea.startswith("#")
    )
    clave = (os.environ.get("E2E_CLAVE_SEED") or valores.get("E2E_CLAVE_SEED", "")).strip()
    return clave or sys.exit(f"Falta E2E_CLAVE_SEED: copiá .env.example a {archivo} y completala.")


# Cuentas del seed del backend. Solo se usan contra el backend local (`_solo_local`).
CLAVE = _clave_del_seed()
SUPERADMIN = "sergio@misiones.gov.ar"
ADMIN_BACKOFFICE = "mariquena@vicegobernacion.gov.ar"
ADMIN_ORGANISMO = "silvestre@silicon.gov.ar"          # ADMIN_ORGANIZATION de Silicon Misiones
ORGANISMO_VICE = "660e8400-e29b-41d4-a716-446655440000"
ORGANISMO_SILICON = "660e8400-e29b-41d4-a716-446655440001"
ROL_AGENT = "550e8400-e29b-41d4-a716-446655440003"

ARGENTINA = timezone(timedelta(hours=-3))  # la zona del navegador en `Corrida.pagina`

expect.set_options(timeout=15_000)


def _solo_local(url: str) -> None:
    if urlparse(url).hostname not in ("localhost", "127.0.0.1"):
        sys.exit(f"Estos e2e crean y modifican datos: solo corren contra un backend local (recibí {url}).")


def plano(texto: str | None) -> str:
    return re.sub(r"\s+", " ", texto or "").strip()


def hora_local(texto: str) -> str:
    """`createdAt` (UTC, sin zona) como lo tiene que mostrar la pantalla."""
    utc = datetime.fromisoformat(texto[:19]).replace(tzinfo=timezone.utc)
    return utc.astimezone(ARGENTINA).strftime("%d/%m/%Y %H:%M")


# ── API ──────────────────────────────────────────────────────────────────────────────────────────────
_tokens: dict[str, str] = {}


class Api:
    """Cliente de la API con la sesión de una cuenta. El token se reutiliza (el login admite 5 por minuto)."""

    def __init__(self, email: str, clave: str = CLAVE) -> None:
        self.email = email
        if email not in _tokens:
            estado, cuerpo = self._pedir("POST", "/api/auth/login", {"email": email, "password": clave}, None)
            if estado != 200:
                raise RuntimeError(f"login de {email}: {estado} {cuerpo}")
            _tokens[email] = cuerpo["data"]["accessToken"]

    @staticmethod
    def _pedir(metodo: str, ruta: str, cuerpo, token: str | None) -> tuple[int, dict]:
        req = urllib.request.Request(
            BACKEND + ruta, method=metodo,
            data=None if cuerpo is None else json.dumps(cuerpo).encode(),
            headers={"Content-Type": "application/json", **({"Authorization": f"Bearer {token}"} if token else {})},
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as res:
                estado, texto = res.status, res.read().decode()
        except urllib.error.HTTPError as err:
            estado, texto = err.code, err.read().decode()
        try:
            return estado, json.loads(texto) if texto else {}
        except ValueError:
            return estado, {"texto": texto}

    def pedir(self, metodo: str, ruta: str, cuerpo=None) -> tuple[int, dict]:
        """(status HTTP, cuerpo completo). Para comprobar rechazos."""
        return self._pedir(metodo, ruta, cuerpo, _tokens[self.email])

    def ok(self, metodo: str, ruta: str, cuerpo=None):
        """`data` de una respuesta 2xx; si no lo es, falla mostrando la respuesta."""
        estado, res = self.pedir(metodo, ruta, cuerpo)
        assert 200 <= estado < 300, f"{metodo} {ruta} → {estado} {res}"
        return res.get("data")


# ── Datos (se preparan por API) ──────────────────────────────────────────────────────────────────────
def crear_plantilla(api: Api, titulo: str, slug: str) -> dict:
    return api.ok("POST", "/api/procedure-template", {"slugBase": slug, "titleBase": titulo, "active": True})


def cuerpo_asignacion(plantilla_id: str, organismo_id: str, **cambios) -> dict:
    return {"procedureTemplateId": plantilla_id, "organismId": organismo_id, "active": True,
            "effectiveFrom": "2026-01-01T00:00:00", "effectiveTo": None, **cambios}


def asignar(plantilla_id: str, organismo_id: str) -> dict:
    """Asigna la plantilla al organismo, vigente desde enero y sin fin. Siempre como SUPERADMIN."""
    return Api(SUPERADMIN).ok("POST", "/api/procedure-template-assignment", cuerpo_asignacion(plantilla_id, organismo_id))


def adoptar(api: Api, plantilla_id: str, organismo_id: str) -> dict:
    """La única forma de tener un trámite del organismo: SUPERADMIN asigna y `api` adopta esa asignación."""
    asignacion = asignar(plantilla_id, organismo_id)
    return api.ok("POST", f"/api/procedure-template-assignment/{asignacion['id']}/adopt")


def cuerpo_ficha(adopcion_id: str, localidad_id: str, slug: str, **cambios) -> dict:
    return {"organismProcedureId": adopcion_id, "locationId": localidad_id, "slug": slug, "url": None,
            "requirements": "DNI vigente", "costs": None, "active": True, **cambios}


def crear_ficha(api: Api, adopcion_id: str, localidad_id: str, slug: str, **cambios) -> dict:
    return api.ok("POST", "/api/organism-procedure-location", cuerpo_ficha(adopcion_id, localidad_id, slug, **cambios))


def crear_usuario(api: Api, email: str, rol_id: str, organismo_id: str | None, nombre: str) -> dict:
    return api.ok("POST", "/api/user", {
        "email": email, "password": CLAVE, "role": rol_id, "organizationId": organismo_id,
        "profileDto": {"firstName": nombre, "lastName": "E2E"},
    })


# ── Corrida ──────────────────────────────────────────────────────────────────────────────────────────
class Corrida:
    """Registra los casos, guarda capturas al fallar y define el código de salida."""

    def __init__(self, nombre: str) -> None:
        _solo_local(BACKEND)
        _solo_local(FRONT)
        self.nombre = nombre
        self.id = datetime.now().strftime("%m%d%H%M%S")
        self.casos: list[tuple[str, str, bool, str]] = []
        self._paginas: list[Page] = []

    def __enter__(self) -> Corrida:
        self._pw = sync_playwright().start()
        self._navegador = self._pw.firefox.launch(headless=os.environ.get("E2E_VISIBLE") != "1")
        print(f"== {self.nombre} · corrida {self.id} · {FRONT} → {BACKEND}")
        return self

    def __exit__(self, tipo, error, _tb) -> bool:
        if tipo is not None:
            self.casos.append(("PREPARACION", "El script no terminó", False, f"{tipo.__name__}: {error}"))
            traceback.print_exception(error)
            self._capturar("PREPARACION")
        self._navegador.close()
        self._pw.stop()
        return tipo is not None and issubclass(tipo, Exception)

    def pagina(self, email: str | None, clave: str = CLAVE) -> Page:
        """Una sesión nueva (contexto propio), ya logueada por la UI; sin `email`, queda sin sesión."""
        pagina = self._navegador.new_context(
            viewport={"width": 1440, "height": 900}, locale="es-AR", timezone_id="America/Argentina/Buenos_Aires",
        ).new_page()
        pagina.set_default_timeout(15_000)
        self._paginas.append(pagina)
        if email:
            login_ui(pagina, email, clave)
        return pagina

    @contextmanager
    def caso(self, caso_id: str, titulo: str):
        """Un caso: si algo adentro falla se registra con captura, y la corrida sigue con el próximo."""
        inicio = time.time()
        try:
            yield
        except Exception as err:  # noqa: BLE001 — cualquier fallo es un caso en FALLA
            detalle = plano(str(err))[:600]
            self.casos.append((caso_id, titulo, False, detalle))
            print(f"FALLA {caso_id} {titulo}\n      {detalle}")
            self._capturar(caso_id)
        else:
            self.casos.append((caso_id, titulo, True, ""))
            print(f"OK    {caso_id} {titulo} ({time.time() - inicio:.1f}s)")

    def _capturar(self, caso_id: str) -> None:
        carpeta = RESULTADOS / f"{self.nombre}_{self.id}"
        carpeta.mkdir(parents=True, exist_ok=True)
        for i, pagina in enumerate(self._paginas):
            try:
                pagina.screenshot(path=str(carpeta / f"{caso_id}_{i}.png"), full_page=True)
            except Exception:  # noqa: BLE001 — la captura es una ayuda: si no se puede, el caso ya figura en FALLA
                pass

    def terminar(self) -> None:
        """Resumen y `exit`: 1 si algún caso falló (o si no corrió ninguno)."""
        fallas = [c for c in self.casos if not c[2]]
        print(f"== {len(self.casos) - len(fallas)} OK · {len(fallas)} FALLA")
        if fallas:
            print(f"   capturas en {RESULTADOS / f'{self.nombre}_{self.id}'}")
        sys.exit(1 if fallas or not self.casos else 0)


# ── UI ───────────────────────────────────────────────────────────────────────────────────────────────
def login_ui(pagina: Page, email: str, clave: str = CLAVE) -> None:
    pagina.goto(f"{FRONT}/auth/login")
    pagina.locator("#email").fill(email)
    pagina.locator("#password").fill(clave)
    pagina.locator("button.auth-submit").click()
    pagina.wait_for_url("**/dashboard/**", timeout=60_000)


def ir(pagina: Page, ruta: str) -> None:
    pagina.goto(FRONT + ruta)


def contenido(pagina: Page) -> Locator:
    return pagina.locator("main#contenido")


def buscar_en_lista(pagina: Page, texto: str) -> None:
    """Filtra una lista y espera a que la búsqueda esté aplicada (va con 200 ms de demora).

    Al aplicarse aparece la barra «Filtros activos» y la tabla baja: si eso pasa entre que se aprieta y se suelta el botón
    del mouse, el clic no cae en la fila. El chip es la señal de que la tabla ya está en su lugar.
    """
    pagina.locator(".list-search__input").fill(texto)
    expect(pagina.locator(".active-filters__chip", has_text=f"Búsqueda: {texto}")).to_be_visible()


def accion(pagina: Page, nombre: str) -> Locator:
    """Botón de la cabecera de la pantalla (`appPageActions`)."""
    return pagina.locator(".admin-layout__header-actions").get_by_role("button", name=nombre, exact=True)


def dialogo(pagina: Page) -> Locator:
    return pagina.locator("mat-dialog-container").last


def confirmar(pagina: Page, boton: str) -> str:
    """Confirma el diálogo abierto, espera a que se cierre y devuelve el texto que mostraba."""
    abierto = dialogo(pagina)
    texto = plano(abierto.inner_text())
    abierto.get_by_role("button", name=boton, exact=True).click()
    expect(pagina.locator("mat-dialog-container")).to_have_count(0)
    return texto


def elegir_opcion(pagina: Page, campo: str, texto: str) -> None:
    """Elige en un `mat-select` por el `id` del campo."""
    pagina.locator(f"#{campo}").click()
    pagina.get_by_role("option", name=texto).first.click()
