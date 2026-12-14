import { Component, ChangeDetectionStrategy, ElementRef, ViewChild, inject } from '@angular/core';
import { AsyncPipe, DecimalPipe } from '@angular/common';
import { Router } from '@angular/router';
import { Observable, Subject, catchError, combineLatest, map, of, startWith, switchMap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { UserRole } from '@core/enums/user-role.enum';
import { AnaliticaFacade } from '@features/analitica';
import { CuentaFacade } from '@features/cuenta';
import { DashboardFacade } from '@features/dashboard';
import { HasPermissionDirective } from '@shared/directives/has-permission.directive';
import { UnavailableDirective } from '@shared/directives/unavailable.directive';
import { LoadingComponent } from '@shared/components/loading/loading.component';
import { AnaliticaPanelComponent } from '../components/analitica-panel/analitica-panel.component';
import { PANELES_DE_ANALITICA } from '../components/analitica-panel/analitica-paneles';
import { DashboardPanelComponent } from '../components/dashboard-panel/dashboard-panel.component';
import { DashboardHomeView, HOME_COPY, toHomeView } from './dashboard.view';

// ── Tipos de vista (placeholders honestos — ver HOME_REDISENO.md §5) ─────────
interface DashboardWidgetFlags {
  queue: boolean;
  myQueue: boolean;
  pipeline: boolean;
  mine: boolean;
  analytics: boolean;
  procedures: boolean;
  audit: boolean;
}

interface PipelineScope {
  icon: string;
  title: string;
  subtitle: string;
  gatePermission: string;
}

/** VM de pantalla del Home: la carga de los widgets como estado explícito (no hay "en blanco"). */
interface DashboardCarga {
  estado: 'cargando' | 'listo' | 'error';
  home?: DashboardHomeView;
}

/** La carga + lo que depende del rol de quien mira (matriz de widgets y alcance del pipeline). */
interface DashboardScreenVM extends DashboardCarga {
  widgets: DashboardWidgetFlags;
  pipelineScope: PipelineScope;
}

const EMPTY_WIDGETS: DashboardWidgetFlags = {
  queue: false, myQueue: false, pipeline: false, mine: false,
  analytics: false, procedures: false, audit: false,
};

/** Matriz de widgets por rol (screens-spec.md §4, HOME_REDISENO.md §4). */
const WIDGETS_BY_ROLE: Record<UserRole, DashboardWidgetFlags> = {
  [UserRole.SUPERADMIN]:          { queue: true,  myQueue: false, pipeline: true, mine: false, analytics: true,  procedures: true,  audit: true },
  [UserRole.ADMIN_BACKOFFICE]:    { queue: true,  myQueue: false, pipeline: true, mine: false, analytics: true,  procedures: true,  audit: true },
  [UserRole.ADMIN_ORGANIZATION]:  { queue: true,  myQueue: true,  pipeline: true, mine: true,  analytics: false, procedures: true,  audit: true },
  [UserRole.AGENT]:                { queue: false, myQueue: true,  pipeline: true, mine: true,  analytics: false, procedures: false, audit: true },
  [UserRole.MANAGER]:             { queue: false, myQueue: false, pipeline: true, mine: false, analytics: true,  procedures: true,  audit: false },
  [UserRole.USER]:                { ...EMPTY_WIDGETS },
};

@Component({
  selector: 'app-dashboard',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    DecimalPipe,
    MatButtonModule,
    UnavailableDirective,
    HasPermissionDirective,
    LoadingComponent,
    AnaliticaPanelComponent,
    DashboardPanelComponent,
  ],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent {
  readonly copy = HOME_COPY;
  readonly panelesDeAnalitica = PANELES_DE_ANALITICA;

  @ViewChild('ejemplos') private ejemplos?: ElementRef<HTMLElement>;

  private readonly facade = inject(DashboardFacade);
  private readonly cuenta = inject(CuentaFacade);
  private readonly router = inject(Router);

  /** Sin saber de qué organismo es la cuenta, un solo aviso en lugar de los paneles de métricas. */
  readonly alcanceDesconocido$ = inject(AnaliticaFacade).alcanceDesconocido$;

  /** Cada emisión vuelve a pedir el Home; `switchMap` descarta un intento anterior en vuelo. */
  private readonly reintentar$ = new Subject<void>();

  /**
   * Carga de los datos de ejemplo (vía facade). Cada intento arranca en `cargando`; un error queda como
   * `error` sin cortar el stream, así "Reintentar" vuelve a disparar la carga.
   */
  private readonly carga$: Observable<DashboardCarga> = this.reintentar$.pipe(
    startWith(undefined),
    switchMap(() =>
      this.facade.loadHome().pipe(
        map((home): DashboardCarga => ({ estado: 'listo', home: toHomeView(home) })),
        startWith<DashboardCarga>({ estado: 'cargando' }),
        catchError(() => of<DashboardCarga>({ estado: 'error' })),
      ),
    ),
  );

  /**
   * Estado de la pantalla, consumido con `async` pipe: la carga + la matriz de widgets del rol. El rol lo
   * expone el facade (`rolDeSesion$`); la pantalla no inyecta la sesión.
   */
  readonly vm$: Observable<DashboardScreenVM> = combineLatest([this.facade.rolDeSesion$, this.carga$]).pipe(
    map(([role, carga]): DashboardScreenVM => ({
      ...carga,
      widgets: (role && WIDGETS_BY_ROLE[role]) || EMPTY_WIDGETS,
      pipelineScope: this.resolvePipelineScope(role),
    })),
  );

  /** El botón desaparece al volver a cargar: el foco pasa a la zona donde va a estar la respuesta. */
  reintentar(): void {
    this.ejemplos?.nativeElement.focus();
    this.reintentar$.next();
  }

  /** `/api/auth/me` solo se vuelve a leer al entrar: es la salida que resuelve el alcance desconocido. */
  cerrarSesion(): void {
    this.cuenta.cerrarSesion();
    this.router.navigate(['/auth/login']);
  }

  private resolvePipelineScope(role: UserRole | null): PipelineScope {
    if (role === UserRole.ADMIN_ORGANIZATION) {
      return { icon: 'git-branch', title: '¿Cómo está el contenido?', subtitle: HOME_COPY.pipelineSubtitles.organism, gatePermission: 'READ_PROCEDURE · scope organismo' };
    }
    if (role === UserRole.AGENT) {
      return { icon: 'git-branch', title: '¿Cómo están tus fichas?', subtitle: HOME_COPY.pipelineSubtitles.agent, gatePermission: 'READ_VARIANT · scope organismo' };
    }
    return { icon: 'git-branch', title: '¿Cómo está el contenido?', subtitle: HOME_COPY.pipelineSubtitles.default, gatePermission: 'READ_PROCEDURE' };
  }
}
