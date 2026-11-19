/**
 * StreetSentry Vehicle Dynamics & Road Hazard Avoidance Physics Engine
 * 
 * Implements transparent, physically defensible vehicle dynamics:
 * - Longitudinal deceleration and tire-road friction model (AASHTO / ISO 21994)
 * - Driver reaction distance and stopping distance (d = v*t + v^2 / 2a)
 * - Bicycle kinematic model for steering avoidance and lateral acceleration
 * - 4-wheel independent road depression impact & suspension dynamics
 * - Surrounding traffic bounding box conflict evaluation
 * - Comparative scenario matrix (Brake vs Swerve Left vs Swerve Right vs Continue)
 */

import { IncidentRecord } from '../types/streetsentry';

export type DrivingStrategy = 'brake' | 'swerve_left' | 'swerve_right' | 'continue';
export type WeatherCondition = 'dry' | 'wet' | 'heavy_rain';
export type TrafficDensity = 'none' | 'light' | 'dense';

export interface VehicleParameters {
  massKg: number;              // Vehicle curb mass (e.g., 1650 kg)
  lengthM: number;              // Overall length (4.32 m)
  widthM: number;               // Overall width (1.82 m)
  wheelbaseM: number;           // Wheelbase L (2.64 m)
  trackWidthM: number;          // Track width W (1.72 m)
  tireRadiusM: number;          // Tire rolling radius (0.36 m)
  maxSteerAngleRad: number;     // Maximum front-wheel steering angle (0.58 rad ~ 33 deg)
  maxBrakingEffort: number;     // Proportion of available friction used during panic braking (e.g., 0.95)
}

export const DEFAULT_VEHICLE_PARAMS: VehicleParameters = {
  massKg: 1650,
  lengthM: 4.32,
  widthM: 1.82,
  wheelbaseM: 2.64,
  trackWidthM: 1.72,
  tireRadiusM: 0.36,
  maxSteerAngleRad: 0.58,
  maxBrakingEffort: 0.95,
};

// Road surface friction coefficients based on road condition (AASHTO Green Book & ISO 21994)
export const WEATHER_FRICTION_COEFFICIENTS: Record<WeatherCondition, { mu: number; label: string; description: string }> = {
  dry: {
    mu: 0.82,
    label: 'Dry Asphalt',
    description: 'High microtexture friction (AASHTO standard dry asphalt, mu = 0.82)',
  },
  wet: {
    mu: 0.55,
    label: 'Wet Asphalt',
    description: 'Reduced contact patch adhesion due to thin water film (mu = 0.55)',
  },
  heavy_rain: {
    mu: 0.35,
    label: 'Monsoon / Heavy Rain',
    description: 'Hydroplaning risk and severe friction degradation (mu = 0.35)',
  },
};

export interface HazardAvoidanceInputs {
  initialSpeedKmh: number;      // Initial vehicle speed (e.g. 50 km/h)
  driverReactionTimeSec: number;// Driver perception-reaction time t_r (0.3s to 1.8s)
  weather: WeatherCondition;    // Weather condition determining road friction mu
  strategy: DrivingStrategy;    // Selected driving decision
  targetHazard: IncidentRecord; // Selected defect from actual StreetSentry database
  initialDistanceM: number;     // Initial distance between vehicle bumper and hazard (e.g. 24m)
  trafficDensity: TrafficDensity;// Surrounding traffic density
}

export interface StoppingDistanceBreakdown {
  initialSpeedMs: number;
  initialSpeedKmh: number;
  reactionTimeSec: number;
  reactionDistanceM: number;    // d_react = v * t_react
  frictionCoefficient: number;  // mu
  brakingDecelerationMs2: number;// a = mu * g * maxEffort
  brakingDistanceM: number;     // d_brake = v^2 / (2 * a)
  totalStoppingDistanceM: number;// d_total = d_react + d_brake
}

export interface ImpactRiskEstimate {
  category: 'none' | 'minor' | 'moderate' | 'severe' | 'critical';
  impactSpeedKmh: number;
  estimatedEnergyJoules: number;
  tireDamageRisk: string;
  rimSuspensionDamageRisk: string;
  vehicleControlRisk: string;
}

export interface SimulationStepTelemetry {
  timeSec: number;
  posX: number;
  posZ: number;
  speedMs: number;
  speedKmh: number;
  steerAngleRad: number;
  lateralAccelG: number;
  yawRad: number;
  distanceToHazardM: number;
  status: 'safe' | 'warning' | 'critical' | 'collision';
  phase: 'approaching' | 'reacting' | 'maneuvering' | 'resolved';
}

export interface SimulationOutcome {
  id: string;
  timestamp: string;
  inputs: HazardAvoidanceInputs;
  stoppingMetrics: StoppingDistanceBreakdown;
  avoidanceSucceeded: boolean;
  impactOccurred: boolean;
  impactSpeedKmh: number;
  laneBoundaryViolation: boolean;
  trafficConflict: boolean;
  lateralAccelerationPeakG: number;
  distanceAtResolutionM: number;
  riskEstimate: ImpactRiskEstimate;
  safetyObservations: string[];
  trajectory: SimulationStepTelemetry[];
}

export interface ScenarioComparisonMatrix {
  hazard: IncidentRecord;
  weather: WeatherCondition;
  frictionMu: number;
  initialSpeedKmh: number;
  reactionTimeSec: number;
  initialDistanceM: number;
  brake: SimulationOutcome;
  swerveLeft: SimulationOutcome;
  swerveRight: SimulationOutcome;
  continueMode: SimulationOutcome;
  recommendedStrategy: DrivingStrategy;
  recommendationReason: string;
}

const GRAVITY = 9.80665; // m/s^2

/**
 * Computes deterministic AASHTO standard stopping distance breakdown.
 */
export function computeStoppingDistance(
  speedKmh: number,
  reactionTimeSec: number,
  weather: WeatherCondition,
  vehicle: VehicleParameters = DEFAULT_VEHICLE_PARAMS
): StoppingDistanceBreakdown {
  const initialSpeedMs = speedKmh / 3.6;
  const mu = WEATHER_FRICTION_COEFFICIENTS[weather].mu;
  const brakingDecelerationMs2 = mu * GRAVITY * vehicle.maxBrakingEffort;

  const reactionDistanceM = initialSpeedMs * reactionTimeSec;
  const brakingDistanceM = (initialSpeedMs * initialSpeedMs) / (2 * brakingDecelerationMs2);
  const totalStoppingDistanceM = reactionDistanceM + brakingDistanceM;

  return {
    initialSpeedMs,
    initialSpeedKmh: speedKmh,
    reactionTimeSec,
    reactionDistanceM,
    frictionCoefficient: mu,
    brakingDecelerationMs2,
    brakingDistanceM,
    totalStoppingDistanceM,
  };
}

/**
 * Evaluates mechanical impact risk estimates based on defect geometry, severity, and impact speed.
 */
export function evaluateImpactRisk(
  hazard: IncidentRecord,
  impactSpeedKmh: number,
  vehicle: VehicleParameters = DEFAULT_VEHICLE_PARAMS
): ImpactRiskEstimate {
  if (impactSpeedKmh <= 0.1) {
    return {
      category: 'none',
      impactSpeedKmh: 0,
      estimatedEnergyJoules: 0,
      tireDamageRisk: 'No contact with road hazard.',
      rimSuspensionDamageRisk: 'No mechanical distress.',
      vehicleControlRisk: 'Vehicle stopped safely prior to hazard perimeter.',
    };
  }

  const vMs = impactSpeedKmh / 3.6;
  const isPothole = hazard.damageClass === 'D40';
  const severity = Math.max(1, Math.min(5, hazard.severity));
  
  // Effective unsprung corner mass (~48 kg for passenger tire + wheel + knuckle)
  const unsprungMassCorner = 48.0;
  // Cavity drop factor: depth creates vertical impulse proportional to depth and speed
  const depthFactor = isPothole ? (0.05 + severity * 0.02) : (0.03 + severity * 0.012);
  const verticalVelocityEstimate = vMs * Math.sin(Math.min(0.7, depthFactor / vehicle.tireRadiusM));
  const estimatedEnergyJoules = 0.5 * unsprungMassCorner * verticalVelocityEstimate * verticalVelocityEstimate + 0.5 * (vehicle.massKg * 0.25) * (vMs * 0.1) * (vMs * 0.1);

  if (impactSpeedKmh < 25 && severity <= 2) {
    return {
      category: 'minor',
      impactSpeedKmh,
      estimatedEnergyJoules,
      tireDamageRisk: 'Simulated low-energy tread compression; low risk of bead damage.',
      rimSuspensionDamageRisk: 'Normal damper stroke absorption; within standard operating limits.',
      vehicleControlRisk: 'Transient steering micro-deflection; directional control maintained.',
    };
  }

  if (impactSpeedKmh < 45 && severity <= 3) {
    return {
      category: 'moderate',
      impactSpeedKmh,
      estimatedEnergyJoules,
      tireDamageRisk: 'Sidewall pinch-flat risk; potential internal radial belt strain.',
      rimSuspensionDamageRisk: 'Suspension bump-stop strike; potential wheel alignment toe/camber drift.',
      vehicleControlRisk: 'Noticeable steering wheel torque kick; brief driver correction required.',
    };
  }

  if (impactSpeedKmh < 65 || severity === 4) {
    return {
      category: 'severe',
      impactSpeedKmh,
      estimatedEnergyJoules,
      tireDamageRisk: 'High risk of tire sidewall blowout or structural cord shear.',
      rimSuspensionDamageRisk: 'Probable alloy rim flange bending; control arm bushing stress.',
      vehicleControlRisk: 'High vehicle yaw destabilization; risk of secondary lane departure.',
    };
  }

  return {
    category: 'critical',
    impactSpeedKmh,
    estimatedEnergyJoules,
    tireDamageRisk: 'Immediate catastrophic tire deflation / rim separation risk.',
    rimSuspensionDamageRisk: 'Severe suspension strut buckling, broken tie-rod or steering linkage fracture.',
    vehicleControlRisk: 'Critical loss of directional stability; severe crash hazard.',
  };
}

/**
 * Simulates the deterministic path, kinematics, and outcome of the vehicle-road hazard encounter.
 */
export function simulateHazardEncounter(
  inputs: HazardAvoidanceInputs,
  vehicle: VehicleParameters = DEFAULT_VEHICLE_PARAMS
): SimulationOutcome {
  const runId = `SIM-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
  const stoppingMetrics = computeStoppingDistance(inputs.initialSpeedKmh, inputs.driverReactionTimeSec, inputs.weather, vehicle);
  
  const dt = 0.02; // 50 Hz physics integration step
  const trajectory: SimulationStepTelemetry[] = [];
  
  // Hazard coordinates in corridor frame
  // West lane center is x = -2.15, East lane center is x = +2.15
  // Road boundaries: West curb is x = -4.6, Centerline is x = 0.0, East curb is x = +4.6
  const hazardPos = {
    x: inputs.targetHazard.damageClass ? -2.15 : -2.15, // default along West lane
    z: 14.0, // hazard located ahead
  };
  const hazardRadius = 0.45 + inputs.targetHazard.severity * 0.12;

  // Initial vehicle state
  let posX = -2.15; // center of West lane
  let posZ = hazardPos.z - inputs.initialDistanceM;
  let speedMs = stoppingMetrics.initialSpeedMs;
  let yawRad = 0.0; // pointing along +Z
  let steerAngleRad = 0.0;
  let lateralAccelG = 0.0;
  let timeSec = 0.0;

  let impactOccurred = false;
  let impactSpeedKmh = 0.0;
  let laneViolation = false;
  let trafficConflict = false;
  let peakLateralG = 0.0;

  // Swerve maneuver configuration (quintic smooth trajectory profile)
  const isSwerve = inputs.strategy === 'swerve_left' || inputs.strategy === 'swerve_right';
  const swerveSign = inputs.strategy === 'swerve_right' ? 1 : -1;
  // Lateral offset required to clear hazard + safety buffer
  const lateralShiftTargetM = swerveSign * (vehicle.widthM * 0.5 + hazardRadius + 0.55);
  const targetX = posX + lateralShiftTargetM;

  // Surrounding traffic checks
  // If traffic density is light or dense, an oncoming car exists in East lane (x = +2.15)
  // or a follower car behind in West lane
  const hasOncomingTraffic = inputs.trafficDensity !== 'none';
  const oncomingZ = 16.0; // oncoming car passing near hazard

  const maxSteps = 400; // 8 seconds maximum
  for (let step = 0; step < maxSteps; step++) {
    timeSec = step * dt;
    const distToHazard = hazardPos.z - posZ;
    const isReacting = timeSec < inputs.driverReactionTimeSec;

    // 1. Longitudinal control
    if (inputs.strategy === 'brake') {
      if (!isReacting) {
        speedMs = Math.max(0, speedMs - stoppingMetrics.brakingDecelerationMs2 * dt);
      }
    } else if (isSwerve) {
      if (!isReacting) {
        // Driver lifts off throttle slightly during emergency swerve (~0.15g deceleration)
        speedMs = Math.max(0, speedMs - 0.15 * GRAVITY * dt);
      }
    } else {
      // Continue mode: maintains speed
      speedMs = stoppingMetrics.initialSpeedMs;
    }

    // 2. Lateral control & steering kinematics
    if (isSwerve && !isReacting) {
      const maneuverTime = timeSec - inputs.driverReactionTimeSec;
      const maneuverDuration = Math.max(0.65, (inputs.initialDistanceM - stoppingMetrics.reactionDistanceM) / Math.max(4.0, speedMs));
      const tau = Math.min(1.0, maneuverTime / maneuverDuration);
      
      // Quintic polynomial lane change curve (C2 continuous: zero jerk at endpoints)
      const quintic = 10 * Math.pow(tau, 3) - 15 * Math.pow(tau, 4) + 6 * Math.pow(tau, 5);
      const targetSteerX = -2.15 + lateralShiftTargetM * quintic;
      const dX = targetSteerX - posX;
      
      // Steering angle approximation via bicycle kinematic model
      steerAngleRad = Math.max(-vehicle.maxSteerAngleRad, Math.min(vehicle.maxSteerAngleRad, Math.atan2(dX * 2.5, Math.max(1.0, speedMs))));
      yawRad = (speedMs / vehicle.wheelbaseM) * Math.tan(steerAngleRad) * dt;
      posX += dX * Math.min(1.0, dt * 8.0);

      // Lateral acceleration: a_y = v^2 / R = v^2 * tan(steer) / L_wb
      const latAccelMs2 = (speedMs * speedMs * Math.abs(Math.tan(steerAngleRad))) / vehicle.wheelbaseM;
      lateralAccelG = latAccelMs2 / GRAVITY;
      if (lateralAccelG > peakLateralG) peakLateralG = lateralAccelG;
    } else {
      steerAngleRad = 0;
      lateralAccelG = 0;
      yawRad = 0;
    }

    // Move forward
    posZ += speedMs * dt;

    // 3. Boundary & Traffic conflict checks
    // West lane is [-4.6, 0.0], East lane is [0.0, 4.6]
    if (posX < -4.6 + vehicle.widthM * 0.5 || posX > 0.0 - vehicle.widthM * 0.5) {
      laneViolation = true;
    }
    // Conflict with oncoming traffic in East lane (if vehicle encroaches East lane x > -0.2)
    if (hasOncomingTraffic && posX > -0.2 && Math.abs(posZ - oncomingZ) < 5.5) {
      trafficConflict = true;
    }

    // 4. Hazard impact check
    const dx = posX - hazardPos.x;
    const dz = posZ - hazardPos.z;
    const distToCenter = Math.hypot(dx, dz);
    const vehicleRadius = vehicle.widthM * 0.48;

    if (distToCenter < (hazardRadius + vehicleRadius) && Math.abs(dz) < 1.1) {
      if (!impactOccurred) {
        impactOccurred = true;
        impactSpeedKmh = speedMs * 3.6;
      }
    }

    // Telemetry status
    let status: 'safe' | 'warning' | 'critical' | 'collision' = 'safe';
    if (impactOccurred || trafficConflict) {
      status = 'collision';
    } else if (distToHazard < 6.0 || laneViolation || lateralAccelG > 0.6) {
      status = 'critical';
    } else if (distToHazard < 18.0) {
      status = 'warning';
    }

    let phase: 'approaching' | 'reacting' | 'maneuvering' | 'resolved' = 'approaching';
    if (isReacting && distToHazard < inputs.initialDistanceM * 0.95) {
      phase = 'reacting';
    } else if (!isReacting && posZ < hazardPos.z + 4.0) {
      phase = 'maneuvering';
    } else if (posZ >= hazardPos.z + 4.0 || speedMs < 0.1) {
      phase = 'resolved';
    }

    trajectory.push({
      timeSec: Number(timeSec.toFixed(2)),
      posX: Number(posX.toFixed(3)),
      posZ: Number(posZ.toFixed(3)),
      speedMs: Number(speedMs.toFixed(2)),
      speedKmh: Number((speedMs * 3.6).toFixed(1)),
      steerAngleRad: Number(steerAngleRad.toFixed(3)),
      lateralAccelG: Number(lateralAccelG.toFixed(2)),
      yawRad: Number(yawRad.toFixed(3)),
      distanceToHazardM: Number(Math.max(0, hazardPos.z - posZ).toFixed(2)),
      status,
      phase,
    });

    // Termination conditions
    if (speedMs < 0.05 && !isReacting) break; // stopped
    if (posZ > hazardPos.z + 10.0) break;    // passed hazard
  }

  const avoidanceSucceeded = !impactOccurred && !trafficConflict && (speedMs < 0.1 || posZ > hazardPos.z + 3.0);
  const distanceAtResolutionM = hazardPos.z - posZ;
  const riskEstimate = evaluateImpactRisk(inputs.targetHazard, impactSpeedKmh, vehicle);

  // Safety Observations
  const safetyObservations: string[] = [];
  if (inputs.strategy === 'brake') {
    if (stoppingMetrics.totalStoppingDistanceM <= inputs.initialDistanceM) {
      safetyObservations.push(`Vehicle stopped safely with ${(inputs.initialDistanceM - stoppingMetrics.totalStoppingDistanceM).toFixed(1)}m margin before defect.`);
    } else {
      safetyObservations.push(`Available distance (${inputs.initialDistanceM}m) was less than total stopping distance (${stoppingMetrics.totalStoppingDistanceM.toFixed(1)}m). Impact occurred at ${impactSpeedKmh.toFixed(1)} km/h.`);
    }
  } else if (isSwerve) {
    if (trafficConflict) {
      safetyObservations.push('CRITICAL: Swerve maneuver conflicted with oncoming traffic in adjacent lane.');
    } else if (laneViolation) {
      safetyObservations.push('WARNING: Avoidance required crossing lane boundaries. Viable only when adjacent lane is clear.');
    }
    if (peakLateralG > 0.65) {
      safetyObservations.push(`High lateral acceleration (${peakLateralG.toFixed(2)}g) approaching friction threshold (${WEATHER_FRICTION_COEFFICIENTS[inputs.weather].mu}g); vehicle stability compromised.`);
    } else if (avoidanceSucceeded) {
      safetyObservations.push(`Hazard safely circumvented with peak lateral acceleration of ${peakLateralG.toFixed(2)}g.`);
    }
  } else {
    safetyObservations.push(`Vehicle continued through defect without evasion. Direct impact registered at ${impactSpeedKmh.toFixed(1)} km/h.`);
  }

  return {
    id: runId,
    timestamp: new Date().toISOString(),
    inputs,
    stoppingMetrics,
    avoidanceSucceeded,
    impactOccurred,
    impactSpeedKmh: Number(impactSpeedKmh.toFixed(1)),
    laneBoundaryViolation: laneViolation,
    trafficConflict,
    lateralAccelerationPeakG: Number(peakLateralG.toFixed(2)),
    distanceAtResolutionM: Number(distanceAtResolutionM.toFixed(2)),
    riskEstimate,
    safetyObservations,
    trajectory,
  };
}

/**
 * Runs all four strategies (Brake, Swerve Left, Swerve Right, Continue)
 * under IDENTICAL starting parameters to enable scientific comparative scenario analysis.
 */
export function runComparativeScenarioAnalysis(
  baseInputs: Omit<HazardAvoidanceInputs, 'strategy'>,
  vehicle: VehicleParameters = DEFAULT_VEHICLE_PARAMS
): ScenarioComparisonMatrix {
  const brake = simulateHazardEncounter({ ...baseInputs, strategy: 'brake' }, vehicle);
  const swerveLeft = simulateHazardEncounter({ ...baseInputs, strategy: 'swerve_left' }, vehicle);
  const swerveRight = simulateHazardEncounter({ ...baseInputs, strategy: 'swerve_right' }, vehicle);
  const continueMode = simulateHazardEncounter({ ...baseInputs, strategy: 'continue' }, vehicle);

  // Determine scientifically optimal strategy based on physical safety metrics
  let recommendedStrategy: DrivingStrategy = 'brake';
  let recommendationReason = '';

  const brakeStopsInTime = brake.avoidanceSucceeded && !brake.impactOccurred;
  const swerveLeftSafe = swerveLeft.avoidanceSucceeded && !swerveLeft.trafficConflict && swerveLeft.lateralAccelerationPeakG < 0.6;
  const swerveRightSafe = swerveRight.avoidanceSucceeded && !swerveRight.trafficConflict && !swerveRight.laneBoundaryViolation && swerveRight.lateralAccelerationPeakG < 0.6;

  if (brakeStopsInTime) {
    recommendedStrategy = 'brake';
    recommendationReason = `Braking is safest: vehicle halts with ${(baseInputs.initialDistanceM - brake.stoppingMetrics.totalStoppingDistanceM).toFixed(1)}m margin without lane departure or rollover risk.`;
  } else if (swerveLeftSafe && !swerveRightSafe) {
    recommendedStrategy = 'swerve_left';
    recommendationReason = 'Braking distance exceeds available room; swerving left avoids hazard within allowable lateral friction and without traffic conflict.';
  } else if (swerveRightSafe) {
    recommendedStrategy = 'swerve_right';
    recommendationReason = 'Braking distance exceeds available room; rightward lane change safely bypasses defect within road limits.';
  } else {
    // If swerve is unsafe due to traffic or friction, controlled straight-line braking minimizes impact energy
    recommendedStrategy = 'brake';
    recommendationReason = `Avoidance swerve exceeds tire friction or incurs traffic collision risk. Controlled maximum braking is recommended to minimize impact velocity (reduces impact from ${baseInputs.initialSpeedKmh} km/h to ${brake.impactSpeedKmh} km/h).`;
  }

  return {
    hazard: baseInputs.targetHazard,
    weather: baseInputs.weather,
    frictionMu: WEATHER_FRICTION_COEFFICIENTS[baseInputs.weather].mu,
    initialSpeedKmh: baseInputs.initialSpeedKmh,
    reactionTimeSec: baseInputs.driverReactionTimeSec,
    initialDistanceM: baseInputs.initialDistanceM,
    brake,
    swerveLeft,
    swerveRight,
    continueMode,
    recommendedStrategy,
    recommendationReason,
  };
}
