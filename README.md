# TRANS-SIM
### Transport Phenomena & Computational Simulation Laboratory

**Visualize the Physics. Understand the Phenomena.**

TRANS-SIM is a browser-based educational simulation platform designed for Chemical Engineering students to explore Transport Phenomena through interactive computational fluid dynamics (CFD), heat transfer and scientific visualization.

The platform aims to bridge the gap between theoretical engineering concepts and physical understanding through real-time numerical simulation.

**Live Application:** https://trans-sim.vercel.app

---

## Overview

Understanding fluid flow and heat transfer often requires visualizing physical phenomena that are difficult to observe directly.

TRANS-SIM provides an interactive computational environment where students can investigate how fluids behave around obstacles, how temperature distributions develop, and how engineering parameters influence transport processes.

The platform combines numerical computation, scientific visualization and educational explanations in a unified interface.

## Key Features

### 1. Interactive CFD Simulation
- Two-dimensional fluid flow visualization.
- Obstacle-based flow experiments.
- Pressure-driven and velocity-inlet configurations.
- Interactive geometry manipulation.
- Velocity field visualization.
- Streamlines and tracer particles.

### 2. Heat Transfer Simulation
- Coupled thermal advection-diffusion.
- Heated obstacle configurations.
- Temperature distribution visualization.
- Thermal boundary-layer exploration.
- Heat flux analysis.

### 3. Scientific Visualization

Explore five visualization modes:

- Velocity
- Pressure
- Vorticity
- Temperature
- Combined

### 4. Engineering Parameters

Explore the influence of:

- Pressure drop.
- Dynamic viscosity.
- Fluid density.
- Inlet velocity.
- Surface temperature.
- Inlet temperature.
- Thermal diffusivity.
- Computational grid resolution.

### 5. Engineering Calculations

The platform includes calculations and visualizations for important dimensionless quantities:

- Reynolds number (Re).
- Prandtl number (Pr).
- Nusselt number (Nu).

### 6. Educational Environment

- Governing equations.
- Physics explanations.
- Interactive experiments.
- Engineering observations.
- Numerical diagnostics.

---

## Technology Stack

| Component | Technology |
|---|---|
| Frontend | React + TypeScript |
| Build Tool | Vite |
| Styling | Tailwind CSS |
| Icons | Lucide React |
| GPU Computing | WebGPU |
| GPU Shaders | WGSL |
| Scientific Visualization | Canvas / WebGPU |
| Version Control | Git + GitHub |
| Deployment | Vercel |

## Computational Methodology

TRANS-SIM is designed around computational methods used in transport phenomena.

### Fluid Dynamics

The initial CFD architecture uses the two-dimensional D2Q9 Lattice Boltzmann Method (LBM).

The numerical framework includes:
- Collision and streaming operations.
- Macroscopic variable extraction.
- Computational obstacle boundaries.
- Fluid velocity and density fields.

### Heat Transfer

Thermal transport is represented by the advection-diffusion equation:

∂T/∂t + u·∇T = α∇²T

The thermal field is coupled to the calculated fluid velocity field.

### Dimensionless Analysis

Reynolds number:

Re = ρUL/μ

Prandtl number:

Pr = ν/α

Nusselt number:

Nu = hL/k

The platform is intended for educational exploration, with numerical accuracy and applicable operating regimes requiring appropriate benchmark validation.

---

## Application Architecture

The software follows a modular architecture separating numerical computation, scientific visualization and user interface components.

```text
TRANS-SIM
│
├── src/
│   ├── components/
│   │   ├── Simulation/
│   │   ├── Controls/
│   │   ├── Results/
│   │   └── Learning/
│   │
│   ├── solver/
│   │   ├── lbm/
│   │   ├── thermal/
│   │   ├── geometry/
│   │   └── boundaries/
│   │
│   ├── gpu/
│   │   ├── device/
│   │   ├── buffers/
│   │   └── shaders/
│   │
│   ├── renderer/
│   ├── physics/
│   ├── experiments/
│   └── types/
│
├── public/
├── index.html
├── package.json
└── vite.config.ts
```

*Directory names should be updated if the implementation differs from this conceptual architecture.*

---

## Getting Started

### Prerequisites

- Node.js
- npm
- Git
- A modern browser

### Installation

Clone the repository:

```bash
git clone https://github.com/adityachandak20/trans-sim.git
```

Navigate to the project:

```bash
cd trans-sim
```

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Open the local URL displayed in your terminal.

### Production Build

```bash
npm run build
```

### Preview Production Build

```bash
npm run preview
```

## Browser Compatibility

TRANS-SIM uses WebGPU for accelerated computation where supported.

A compatible browser, operating system and graphics driver are required for WebGPU functionality.

A CPU fallback is provided for environments where WebGPU is unavailable, subject to performance limitations.

---

## Project Objectives

1. Make Transport Phenomena easier to understand through visualization.
2. Demonstrate the relationship between fluid mechanics and heat transfer.
3. Provide an interactive environment for engineering experiments.
4. Connect mathematical equations with computational results.
5. Encourage computational thinking among Chemical Engineering students.

## Future Development

Potential extensions include:

- Advanced collision models such as TRT and MRT.
- Three-dimensional CFD.
- Mass transfer and species diffusion.
- Heat exchanger simulation.
- Packed-bed flow.
- Mixing tank analysis.
- Advanced benchmark validation.
- Comparative simulation experiments.

## Intended Audience

- Chemical Engineering students.
- Engineering educators.
- Researchers exploring educational CFD tools.
- Students learning numerical methods and transport phenomena.

## Project Information

**Project:** TRANS-SIM  
**Full Name:** Transport Phenomena & Computational Simulation Laboratory  
**Domain:** Chemical Engineering / Computational Fluid Dynamics  
**Platform:** Browser-based scientific simulation  
**Deployment:** Vercel  
**Repository:** https://github.com/adityachandak20/trans-sim

---

*TRANS-SIM — Visualize the Physics. Understand the Phenomena.*
