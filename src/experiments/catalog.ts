import type { ExperimentDefinition } from '../types/simulation';

export const EXPERIMENTS: ExperimentDefinition[] = [
  {
    id: 'forced-convection-rock',
    title: 'Forced Convection Around a Heated Irregular Obstacle',
    category: 'Heat Transfer',
    status: 'active',
    summary:
      'Primary release experiment: coupled incompressible D2Q9 flow and thermal advection-diffusion around an isothermal irregular rock geometry.',
    defaultVizMode: 'combined',
    config: {
      flow: {
        inletMode: 'velocity',
        pressureDropPa: 2.5,
        inletVelocityMs: 0.028,
        viscosityPas: 0.009,
        densityKgm3: 998,
        wallCondition: 'no-slip',
      },
      thermal: {
        obstacleTempK: 353.15,
        inletTempK: 293.15,
        conductivityWmK: 0.6,
        specificHeatJkgK: 4184,
        thermalDiffusivityM2s: 1.8e-5,
      },
      geometry: {
        type: 'rock',
        centerX: 0.28,
        centerY: 0.5,
        sizeMeters: 0.038,
        angleDeg: 12,
        nacaCode: '2412',
        customStrokes: [],
      },
      numerical: {
        gridPreset: 'low',
        domainLengthM: 0.4,
        domainHeightM: 0.2,
        timestepS: 0,
        speedMultiplier: 1,
        stepsPerFrame: 6,
      },
    },
    education: {
      objective:
        'Investigate how an irregular bluff body perturbs laminar/transitional channel flow, forms hydrodynamic & thermal boundary layers, and transfers heat via forced convection.',
      physicalExplanation:
        'As cool fluid enters at T_inlet, momentum diffuses from the no-slip walls and stagnates at the leading face of the heated rock. Fluid accelerates around the shoulders of the obstacle, thinning the local thermal boundary layer and increasing local heat flux q″ = -k(∂T/∂n). Downstream, separated shear layers carry thermal energy into the wake.',
      initialConditions:
        'Fluid initialized with developed laminar profile at T = T_inlet (293.15 K). Obstacle held at constant isothermal surface temperature T_obs (353.15 K).',
      boundaryConditions:
        'Inlet: Zou-He parabolic velocity + Dirichlet T = T_inlet. Outlet: Fixed reference pressure + zero-gradient ∂T/∂x = 0. Channel walls: No-slip adiabatic. Obstacle: Half-way bounce-back + isothermal T = T_obs.',
      procedure: [
        'Observe the initial stagnation point and thermal boundary layer growth around the rock.',
        'Switch between Velocity, Pressure, Vorticity, Temperature, and Combined visualization modes.',
        'Use the hover probe near the leading edge vs. rear wake to compare local velocity and heat flux.',
        'Decrease viscosity or increase inlet velocity to push Re > 50 and observe unsteady vortex shedding.',
      ],
      expectedObservations: [
        'High pressure and steep temperature gradient (high q″) on the windward stagnation face.',
        'Flow acceleration and low pressure over the upper and lower rock shoulders.',
        'Elongated thermal wake behind the obstacle; oscillatory von Kármán plume at higher Re.',
      ],
      engineeringInterpretation:
        'In chemical engineering heat exchangers and packed-bed reactors, irregular particles create asymmetric wakes that enhance convective mixing (higher Nu) at the cost of increased form drag (higher ΔP).',
    },
  },
  {
    id: 'cylinder-vortex-shedding',
    title: 'Flow Around a Circular Cylinder (Vortex Shedding)',
    category: 'External Flow',
    status: 'active',
    summary:
      'Classic bluff-body aerodynamics: examine wake separation, drag/lift oscillations, and Strouhal number.',
    defaultVizMode: 'vorticity',
    config: {
      flow: {
        inletMode: 'velocity',
        pressureDropPa: 2.0,
        inletVelocityMs: 0.045,
        viscosityPas: 0.001,
        densityKgm3: 998,
        wallCondition: 'no-slip',
      },
      thermal: {
        obstacleTempK: 333.15,
        inletTempK: 293.15,
        conductivityWmK: 0.6,
        specificHeatJkgK: 4184,
        thermalDiffusivityM2s: 1.43e-5,
      },
      geometry: {
        type: 'cylinder',
        centerX: 0.25,
        centerY: 0.5,
        sizeMeters: 0.032,
        angleDeg: 0,
        nacaCode: '2412',
        customStrokes: [],
      },
      numerical: {
        gridPreset: 'low',
        domainLengthM: 0.4,
        domainHeightM: 0.2,
        timestepS: 0,
        speedMultiplier: 1,
        stepsPerFrame: 6,
      },
    },
    education: {
      objective:
        'Observe the transition from steady twin recirculation vortices to periodic von Kármán vortex shedding as Reynolds number increases.',
      physicalExplanation:
        'Above Re ≈ 47, the symmetric wake behind a circular cylinder becomes linearly unstable. Alternating clockwise and counter-clockwise vortices shed from the top and bottom shear layers at a dimensionless Strouhal frequency St = fD/U ≈ 0.18–0.21.',
      initialConditions: 'Developed channel flow at uniform temperature.',
      boundaryConditions: 'No-slip cylinder surface, parabolic inlet, pressure outlet.',
      procedure: [
        'Run in Vorticity mode to clearly distinguish clockwise (blue) and counter-clockwise (red) vortices.',
        'Drag the cylinder or adjust diameter to see blockage effects.',
        'Monitor Strouhal number and C_D in the Results panel.',
      ],
      expectedObservations: [
        'Alternating signed vorticity street downstream of the cylinder.',
        'Periodic oscillation in lift coefficient C_L.',
      ],
      engineeringInterpretation:
        'Vortex shedding drives flow-induced vibration in shell-and-tube heat exchanger tube bundles and vortex-shedding flowmeters.',
    },
  },
  {
    id: 'airfoil-external-flow',
    title: 'NACA Airfoil Flow & Angle of Attack',
    category: 'External Flow',
    status: 'active',
    summary:
      'Streamlined NACA 2412 airfoil demonstrating lift generation, boundary-layer attachment, and stall at high angle of attack.',
    defaultVizMode: 'velocity',
    config: {
      flow: {
        inletMode: 'velocity',
        pressureDropPa: 2.0,
        inletVelocityMs: 0.04,
        viscosityPas: 0.001,
        densityKgm3: 998,
        wallCondition: 'free-slip',
      },
      thermal: {
        obstacleTempK: 323.15,
        inletTempK: 293.15,
        conductivityWmK: 0.6,
        specificHeatJkgK: 4184,
        thermalDiffusivityM2s: 1.43e-5,
      },
      geometry: {
        type: 'airfoil',
        centerX: 0.3,
        centerY: 0.5,
        sizeMeters: 0.075,
        angleDeg: 8,
        nacaCode: '2412',
        customStrokes: [],
      },
      numerical: {
        gridPreset: 'low',
        domainLengthM: 0.4,
        domainHeightM: 0.2,
        timestepS: 0,
        speedMultiplier: 1,
        stepsPerFrame: 6,
      },
    },
    education: {
      objective:
        'Analyze pressure asymmetry (Bernoulli acceleration) over a cambered NACA airfoil and flow separation at high angles of attack.',
      physicalExplanation:
        'Flow accelerates over the curved upper surface, creating a low-pressure suction zone compared to the lower pressure surface, generating net lift. At excessive angles of attack (> 15°), adverse pressure gradients cause boundary-layer separation (stall).',
      initialConditions: 'Free-stream flow around NACA 2412 airfoil.',
      boundaryConditions: 'Free-slip channel walls to minimize wall blockage, no-slip airfoil.',
      procedure: [
        'Inspect Pressure mode to view the suction peak on the upper leading edge.',
        'Increase Angle of Attack from 5° to 22° and observe wake separation.',
      ],
      expectedObservations: [
        'Attached smooth streamlines at low angle of attack.',
        'Massive wake separation and drag spike at high angle of attack.',
      ],
      engineeringInterpretation:
        'Demonstrates streamlined vs. bluff-body drag reduction and boundary-layer separation physics.',
    },
  },
  {
    id: 'poiseuille-channel',
    title: 'Laminar Channel Flow (Poiseuille)',
    category: 'Internal Flow',
    status: 'active',
    summary:
      'Pressure-driven internal channel flow demonstrating parabolic velocity development and Hagen-Poiseuille pressure drop.',
    defaultVizMode: 'velocity',
    config: {
      flow: {
        inletMode: 'pressure',
        pressureDropPa: 0.8,
        inletVelocityMs: 0.02,
        viscosityPas: 0.005,
        densityKgm3: 998,
        wallCondition: 'no-slip',
      },
      thermal: {
        obstacleTempK: 300,
        inletTempK: 293.15,
        conductivityWmK: 0.6,
        specificHeatJkgK: 4184,
        thermalDiffusivityM2s: 1.43e-5,
      },
      geometry: {
        type: 'custom',
        centerX: 0.5,
        centerY: 0.5,
        sizeMeters: 0.02,
        angleDeg: 0,
        nacaCode: '0012',
        customStrokes: [],
      },
      numerical: {
        gridPreset: 'low',
        domainLengthM: 0.4,
        domainHeightM: 0.2,
        timestepS: 0,
        speedMultiplier: 1,
        stepsPerFrame: 6,
      },
    },
    education: {
      objective:
        'Verify how pressure gradients drive viscous channel flow to a parabolic Poiseuille velocity profile.',
      physicalExplanation:
        'In steady, fully developed laminar flow between parallel plates, the pressure gradient dP/dx balances viscous shear stress μ(d²u/dy²), yielding u(y) = (ΔP / 2μL) y(H - y).',
      initialConditions: 'Quiescent/low-velocity fluid in an unobstructed channel.',
      boundaryConditions: 'No-slip top and bottom walls, periodic pressure-driven forcing.',
      procedure: [
        'Adjust Pressure Drop (Pa) and Dynamic Viscosity (Pa·s).',
        'Observe linear scaling of centerline velocity with ΔP/μ.',
      ],
      expectedObservations: [
        'Parabolic velocity profile with zero velocity at both walls and maximum at y = H/2.',
      ],
      engineeringInterpretation:
        'Forms the basis for pressure-drop sizing of laminar process piping, microfluidic channels, and membrane modules.',
    },
  },
  {
    id: 'species-diffusion',
    title: 'Species Diffusion & Concentration Distribution',
    category: 'Mass Transfer',
    status: 'coming-soon',
    summary:
      'Coupled scalar species transport (∂C/∂t + u·∇C = D∇²C) for mass transfer boundary layers (Scheduled Phase 2 module).',
    defaultVizMode: 'temperature',
    config: {
      flow: {
        inletMode: 'velocity',
        pressureDropPa: 2.0,
        inletVelocityMs: 0.03,
        viscosityPas: 0.001,
        densityKgm3: 998,
        wallCondition: 'no-slip',
      },
      thermal: {
        obstacleTempK: 353.15,
        inletTempK: 293.15,
        conductivityWmK: 0.6,
        specificHeatJkgK: 4184,
        thermalDiffusivityM2s: 1.43e-5,
      },
      geometry: {
        type: 'cylinder',
        centerX: 0.28,
        centerY: 0.5,
        sizeMeters: 0.035,
        angleDeg: 0,
        nacaCode: '2412',
        customStrokes: [],
      },
      numerical: {
        gridPreset: 'low',
        domainLengthM: 0.4,
        domainHeightM: 0.2,
        timestepS: 0,
        speedMultiplier: 1,
        stepsPerFrame: 6,
      },
    },
    education: {
      objective: 'Demonstrate mass transfer analogy (Sh vs Nu, Sc vs Pr) in convective flow.',
      physicalExplanation:
        'By the Chilton-Colburn analogy, species concentration C obeys the exact same advection-diffusion PDE as temperature T when thermal diffusivity α is replaced by mass diffusivity D_AB.',
      initialConditions: 'Zero-concentration inlet stream.',
      boundaryConditions: 'Fixed surface concentration at obstacle.',
      procedure: ['Coming in Phase 2 release; explore Forced Convection in the meantime.'],
      expectedObservations: ['Thin concentration boundary layer at high Schmidt number.'],
      engineeringInterpretation: 'Governs catalytic surface reactions, dissolution, and membrane transport.',
    },
  },
];
