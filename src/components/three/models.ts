import * as THREE from 'three';
import { IncidentRecord } from '../../types/streetsentry';

export interface VehicleHandles {
  group: THREE.Group;
  chassisGroup: THREE.Group;
  wheels: THREE.Group[];
  headlights: THREE.MeshStandardMaterial;
  tailLightsMat: THREE.MeshStandardMaterial;
  beaconMat: THREE.MeshStandardMaterial;
  laserMat: THREE.MeshBasicMaterial;
  lidarHead: THREE.Mesh;
  lidarFan: THREE.Mesh;
  hitProxy: THREE.Mesh;
  dispose: () => void;
}

export interface IncidentMarkerHandles {
  group: THREE.Group;
  hitProxy: THREE.Mesh;
  beaconRingMat: THREE.MeshStandardMaterial;
  overlayBadge?: THREE.Group;
  waterPuddle?: THREE.Mesh;
  dimensionCallout?: THREE.Group;
  dispose: () => void;
}

/**
 * 11-part composite Autonomous Road Inspection Survey Vehicle (THREE.Group).
 * Grounded bottom-center at y = 0; uses ExtrudeGeometry bevels, LatheGeometry LiDAR dome,
 * and distinct roughness/metalness contrast across adjacent parts.
 */
export function createInspectionVehicle(
  contactShadowTex: THREE.CanvasTexture,
  isSoftwareGl: boolean
): VehicleHandles {
  const group = new THREE.Group();
  group.name = 'StreetSentrySurveyVehicle';

  const disposables: Array<{ dispose: () => void }> = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T) => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T) => {
    disposables.push(m);
    return m;
  };

  // Materials with deliberate roughness/metalness separation (>= 0.25)
  const fleetBodyMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xf4f1ea,
      roughness: 0.36,
      metalness: 0.12,
      clearcoat: 0.65,
      clearcoatRoughness: 0.18,
    })
  );
  const civicAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      roughness: 0.44,
      metalness: 0.18,
    })
  );
  const darkTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1c1917,
      roughness: 0.84,
      metalness: 0.06,
    })
  );
  const brushedAlloyMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xd6d3d1,
      roughness: 0.22,
      metalness: 0.9,
      anisotropy: 0.75,
    })
  );
  const cabGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x1e293b,
      roughness: 0.08,
      metalness: 0.1,
      clearcoat: 1.0,
      transparent: true,
      opacity: isSoftwareGl ? 0.55 : 0.78,
    })
  );
  const headlights = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xfde68a,
      emissiveIntensity: 0.5,
      roughness: 0.2,
      metalness: 0.1,
    })
  );
  const tailLightsMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0xef4444,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.1,
    })
  );
  const beaconMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.85,
      roughness: 0.2,
      metalness: 0.2,
    })
  );

  // Soft radial contact shadow beneath vehicle chassis (y = 0.014)
  const shadowGeo = trackGeo(new THREE.PlaneGeometry(2.6, 4.9));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    })
  );
  const contactShadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadowMesh.position.y = 0.014;
  group.add(contactShadowMesh);

  // Dynamic Vehicle Chassis (articulates suspension heave, acceleration dive, & centrifugal roll)
  const chassisGroup = new THREE.Group();
  chassisGroup.name = 'VehicleChassis';
  group.add(chassisGroup);

  // 1. Primary silhouette: Extruded beveled chassis profile (side profile extruded along X)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-2.05, 0.34);
  hullShape.lineTo(2.05, 0.34);
  hullShape.lineTo(2.12, 0.76);
  hullShape.lineTo(1.88, 1.05);
  hullShape.lineTo(1.22, 1.56);
  hullShape.lineTo(-1.82, 1.56);
  hullShape.lineTo(-2.05, 1.38);
  hullShape.lineTo(-2.08, 0.72);
  hullShape.closePath();

  const hullGeo = trackGeo(
    new THREE.ExtrudeGeometry(hullShape, {
      depth: 1.66,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.06,
      bevelSegments: 3,
      steps: 1,
    })
  );
  hullGeo.center();
  // Rotate so length is along +Z (nose at +Z) and width along X
  hullGeo.rotateY(-Math.PI / 2);
  hullGeo.computeBoundingBox();
  const hullMesh = new THREE.Mesh(hullGeo, fleetBodyMat);
  hullMesh.position.y = 0.98;
  hullMesh.castShadow = !isSoftwareGl;
  hullMesh.receiveShadow = true;
  chassisGroup.add(hullMesh);

  // 2. Lower rocker bumper skirt (dark matte composite)
  const skirtGeo = trackGeo(new THREE.BoxGeometry(1.76, 0.22, 4.32));
  const skirtMesh = new THREE.Mesh(skirtGeo, darkTrimMat);
  skirtMesh.position.y = 0.36;
  skirtMesh.castShadow = !isSoftwareGl;
  chassisGroup.add(skirtMesh);

  // 3. Blue municipal side stripe belt (Extruded trim)
  const stripeGeo = trackGeo(new THREE.BoxGeometry(1.83, 0.16, 3.8));
  const stripeMesh = new THREE.Mesh(stripeGeo, civicAccentMat);
  stripeMesh.position.set(0, 0.84, -0.05);
  chassisGroup.add(stripeMesh);

  // 4. Recessed windshield & side glass wrap
  const windshieldGeo = trackGeo(new THREE.BoxGeometry(1.56, 0.44, 0.92));
  const windshieldMesh = new THREE.Mesh(windshieldGeo, cabGlassMat);
  windshieldMesh.position.set(0, 1.32, 1.16);
  windshieldMesh.rotation.x = 0.56;
  chassisGroup.add(windshieldMesh);

  const sideGlassGeo = trackGeo(new THREE.BoxGeometry(1.83, 0.36, 2.1));
  const sideGlassMesh = new THREE.Mesh(sideGlassGeo, cabGlassMat);
  sideGlassMesh.position.set(0, 1.34, -0.2);
  chassisGroup.add(sideGlassMesh);

  // 5. Brushed aluminum roof sensor rack rails (pair)
  const railGeo = trackGeo(new THREE.BoxGeometry(0.07, 0.07, 2.4));
  for (const xPos of [-0.62, 0.62]) {
    const rail = new THREE.Mesh(railGeo, brushedAlloyMat);
    rail.position.set(xPos, 1.68, -0.25);
    rail.castShadow = !isSoftwareGl;
    chassisGroup.add(rail);
  }
  const crossGeo = trackGeo(new THREE.BoxGeometry(1.32, 0.05, 0.12));
  for (const zPos of [0.65, -0.2, -1.05]) {
    const crossbar = new THREE.Mesh(crossGeo, brushedAlloyMat);
    crossbar.position.set(0, 1.71, zPos);
    chassisGroup.add(crossbar);
  }

  // 6. Roof LiDAR & Optical Camera Turret (LatheGeometry stepped turret)
  const lidarPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.24, 0),
    new THREE.Vector2(0.24, 0.06),
    new THREE.Vector2(0.16, 0.1),
    new THREE.Vector2(0.18, 0.22),
    new THREE.Vector2(0.14, 0.27),
    new THREE.Vector2(0, 0.28),
  ];
  const lidarGeo = trackGeo(new THREE.LatheGeometry(lidarPts, 24));
  const lidarTurret = new THREE.Mesh(lidarGeo, brushedAlloyMat);
  lidarTurret.position.set(0, 1.74, 0.55);
  lidarTurret.castShadow = !isSoftwareGl;
  chassisGroup.add(lidarTurret);

  // 6. Spinning LiDAR scanner head with laser fan sweep
  const lidarLensGeo = trackGeo(new THREE.CylinderGeometry(0.165, 0.165, 0.09, 24));
  const lidarHead = new THREE.Mesh(lidarLensGeo, cabGlassMat);
  lidarHead.position.set(0, 1.9, 0.55);
  chassisGroup.add(lidarHead);

  // Animated green/cyan laser fan projection cone sweeping across asphalt
  const laserMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const laserConeGeo = trackGeo(new THREE.ConeGeometry(3.8, 2.2, 16, 1, true, 0, Math.PI / 2.5));
  laserConeGeo.rotateX(Math.PI);
  laserConeGeo.translate(0, -1.1, 0);
  const lidarFan = new THREE.Mesh(laserConeGeo, laserMat);
  lidarHead.add(lidarFan);

  // 7. Rearward angled pavement downward stereo camera pod
  const camPodGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.14, 0.26));
  const camPod = new THREE.Mesh(camPodGeo, darkTrimMat);
  camPod.position.set(0, 1.76, -1.35);
  camPod.rotation.x = -0.25;
  chassisGroup.add(camPod);

  // 8. Amber roof warning lightbar
  const lightbarGeo = trackGeo(new THREE.BoxGeometry(1.12, 0.09, 0.22));
  const lightbar = new THREE.Mesh(lightbarGeo, beaconMat);
  lightbar.position.set(0, 1.76, -0.2);
  chassisGroup.add(lightbar);

  // 9. Twin headlights & tail-lights
  const lampGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.13, 0.08));
  for (const xPos of [-0.6, 0.6]) {
    const hl = new THREE.Mesh(lampGeo, headlights);
    hl.position.set(xPos, 0.68, 2.13);
    chassisGroup.add(hl);

    const tl = new THREE.Mesh(lampGeo, tailLightsMat);
    tl.position.set(xPos, 0.72, -2.13);
    chassisGroup.add(tl);
  }

  // 10. Front slatted radiator grille
  const grilleGeo = trackGeo(new THREE.BoxGeometry(0.76, 0.18, 0.06));
  const grille = new THREE.Mesh(grilleGeo, darkTrimMat);
  grille.position.set(0, 0.58, 2.14);
  chassisGroup.add(grille);

  // 10b. Aerodynamic Side-View Mirrors (driver & passenger)
  const mirrorArmGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.04, 0.08));
  const mirrorHousingGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.18, 0.22));
  for (const mx of [-0.96, 0.96]) {
    const arm = new THREE.Mesh(mirrorArmGeo, darkTrimMat);
    arm.position.set(mx * 0.92, 1.14, 1.05);
    const housing = new THREE.Mesh(mirrorHousingGeo, darkTrimMat);
    housing.position.set(mx, 1.16, 1.05);
    chassisGroup.add(arm, housing);
  }

  // 11. Four composite wheel assemblies (matte tire + brushed alloy rim + lug hub)
  const tireGeo = trackGeo(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 24));
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.255, 16));
  rimGeo.rotateZ(Math.PI / 2);
  const hubGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 0.27, 12));
  hubGeo.rotateZ(Math.PI / 2);

  const wheelCoords: Array<[number, number, number]> = [
    [-0.86, 0.36, 1.32],
    [0.86, 0.36, 1.32],
    [-0.86, 0.36, -1.32],
    [0.86, 0.36, -1.32],
  ];
  const wheels: THREE.Group[] = [];
  for (let idx = 0; idx < wheelCoords.length; idx++) {
    const [wx, wy, wz] = wheelCoords[idx];
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(wx, wy, wz);
    // Allow front wheels to yaw steer while independently rolling around X
    if (idx < 2) {
      wheelGroup.rotation.reorder('YXZ');
    }
    const tire = new THREE.Mesh(tireGeo, darkTrimMat);
    tire.castShadow = !isSoftwareGl;
    const rim = new THREE.Mesh(rimGeo, brushedAlloyMat);
    const hub = new THREE.Mesh(hubGeo, civicAccentMat);
    wheelGroup.add(tire, rim, hub);
    group.add(wheelGroup);
    wheels.push(wheelGroup);
  }

  // 12. Interactive Raycast Hit Proxy (Layer 1)
  const vanProxyGeo = trackGeo(new THREE.BoxGeometry(2.1, 1.85, 4.6));
  const vanProxyMat = trackMat(new THREE.MeshBasicMaterial({ visible: false }));
  const hitProxy = new THREE.Mesh(vanProxyGeo, vanProxyMat);
  hitProxy.position.set(0, 1.0, 0);
  hitProxy.layers.set(1);
  hitProxy.userData = {
    type: 'vehicle',
    vehicleId: 'survey_van',
    name: 'Mobile Road Inspection Van (Ford Transit-350 AWD)',
    role: 'Mobile Mapping & Surface Profilometry',
    speedKmh: 13.8,
    status: 'ACTIVE_PATROL',
    sensors: {
      lidar: '64-Beam LiDAR (1.2M pts/s, 10Hz)',
      camera: 'Dual 4K Stereo Pavement Scanner (60 FPS)',
      gnss: 'RTK-GNSS (±1.2 cm positioning)',
      imu: '6-Axis IMU (1000 Hz accelerometer/gyro)',
    },
  };
  group.add(hitProxy);

  return {
    group,
    chassisGroup,
    wheels,
    headlights,
    tailLightsMat,
    beaconMat,
    laserMat,
    lidarHead,
    lidarFan,
    hitProxy,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

export interface TrafficVehicleHandles {
  group: THREE.Group;
  chassisMesh: THREE.Mesh;
  wheels: THREE.Group[];
  headlightsMat: THREE.MeshStandardMaterial;
  tailLightsMat: THREE.MeshStandardMaterial;
  hazardBlinkerMat: THREE.MeshStandardMaterial;
  boundingBox: THREE.Box3;
  hitProxy: THREE.Mesh;
  setHazardBlinkers: (active: boolean) => void;
  updateBlinkers: (time: number) => void;
  dispose: () => void;
}

export function createTrafficVehicle(
  colorHex: number,
  contactShadowTex: THREE.CanvasTexture,
  isSoftwareGl: boolean
): TrafficVehicleHandles {
  const group = new THREE.Group();
  group.name = 'StreetSentryTrafficVehicle';

  const disposables: Array<{ dispose: () => void }> = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T) => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T) => {
    disposables.push(m);
    return m;
  };

  const bodyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: 0.35,
      metalness: 0.25,
    })
  );
  const darkTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x18181b,
      roughness: 0.85,
      metalness: 0.05,
    })
  );
  const glassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.1,
      metalness: 0.15,
      transparent: true,
      opacity: 0.75,
    })
  );
  const headlightsMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfef08a,
      emissiveIntensity: 0.6,
      roughness: 0.2,
    })
  );
  const tailLightsMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0xef4444,
      emissiveIntensity: 0.5,
      roughness: 0.2,
    })
  );
  const hazardBlinkerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.0,
      roughness: 0.2,
      metalness: 0.1,
    })
  );
  const alloyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.35,
      metalness: 0.75,
    })
  );

  // Soft contact shadow
  const shadowGeo = trackGeo(new THREE.PlaneGeometry(2.3, 4.4));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.5,
    })
  );
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.012;
  group.add(shadowMesh);

  // Aerodynamic Sedan Silhouette profile (extruded along X)
  const sedanShape = new THREE.Shape();
  sedanShape.moveTo(-1.95, 0.32);
  sedanShape.lineTo(1.95, 0.32);
  sedanShape.lineTo(2.02, 0.65);
  sedanShape.lineTo(1.35, 0.76); // Hood to windshield base
  sedanShape.lineTo(0.55, 1.34); // Windshield to roof front
  sedanShape.lineTo(-0.75, 1.34); // Roof
  sedanShape.lineTo(-1.45, 0.78); // Rear windshield to trunk
  sedanShape.lineTo(-1.98, 0.72); // Trunk edge
  sedanShape.closePath();

  const sedanGeo = trackGeo(
    new THREE.ExtrudeGeometry(sedanShape, {
      depth: 1.58,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelSegments: 2,
      steps: 1,
    })
  );
  sedanGeo.center();
  sedanGeo.rotateY(-Math.PI / 2);
  const sedanMesh = new THREE.Mesh(sedanGeo, bodyMat);
  sedanMesh.position.y = 0.82;
  sedanMesh.castShadow = !isSoftwareGl;
  sedanMesh.receiveShadow = true;
  group.add(sedanMesh);

  // Lower bumper trim & front radiator air dam
  const skirtGeo = trackGeo(new THREE.BoxGeometry(1.68, 0.2, 4.05));
  const skirtMesh = new THREE.Mesh(skirtGeo, darkTrimMat);
  skirtMesh.position.y = 0.34;
  group.add(skirtMesh);

  // Front slatted grille & air intake
  const grilleGeo = trackGeo(new THREE.BoxGeometry(0.72, 0.14, 0.04));
  const grilleMesh = new THREE.Mesh(grilleGeo, darkTrimMat);
  grilleMesh.position.set(0, 0.52, 2.01);
  group.add(grilleMesh);

  // Aerodynamic Side-View Mirrors (driver & passenger)
  const mirrorGeo = trackGeo(new THREE.BoxGeometry(0.12, 0.14, 0.18));
  for (const mx of [-0.88, 0.88]) {
    const mir = new THREE.Mesh(mirrorGeo, darkTrimMat);
    mir.position.set(mx, 0.98, 0.72);
    group.add(mir);
  }

  // Cabin Glass wrap
  const glassGeo = trackGeo(new THREE.BoxGeometry(1.5, 0.46, 1.85));
  const glassMesh = new THREE.Mesh(glassGeo, glassMat);
  glassMesh.position.set(0, 1.15, -0.05);
  group.add(glassMesh);

  // Twin Headlights & Taillights
  const lampGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.1, 0.06));
  for (const xPos of [-0.56, 0.56]) {
    const hl = new THREE.Mesh(lampGeo, headlightsMat);
    hl.position.set(xPos, 0.62, 2.0);
    group.add(hl);

    const tl = new THREE.Mesh(lampGeo, tailLightsMat);
    tl.position.set(xPos, 0.66, -2.0);
    group.add(tl);
  }

  // 4 Amber Emergency Hazard Blinkers (front & rear corners)
  const blinkerGeo = trackGeo(new THREE.BoxGeometry(0.12, 0.08, 0.05));
  for (const xPos of [-0.74, 0.74]) {
    const fb = new THREE.Mesh(blinkerGeo, hazardBlinkerMat);
    fb.position.set(xPos, 0.62, 1.98);
    group.add(fb);

    const rb = new THREE.Mesh(blinkerGeo, hazardBlinkerMat);
    rb.position.set(xPos, 0.66, -1.98);
    group.add(rb);
  }

  // Wheels
  const tireGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 20));
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = trackGeo(new THREE.CylinderGeometry(0.19, 0.19, 0.23, 14));
  rimGeo.rotateZ(Math.PI / 2);

  const wheelCoords: Array<[number, number, number]> = [
    [-0.82, 0.32, 1.25],
    [0.82, 0.32, 1.25],
    [-0.82, 0.32, -1.25],
    [0.82, 0.32, -1.25],
  ];
  const wheels: THREE.Group[] = [];
  for (const [wx, wy, wz] of wheelCoords) {
    const wGroup = new THREE.Group();
    wGroup.position.set(wx, wy, wz);
    const tire = new THREE.Mesh(tireGeo, darkTrimMat);
    tire.castShadow = !isSoftwareGl;
    const rim = new THREE.Mesh(rimGeo, alloyMat);
    wGroup.add(tire, rim);
    group.add(wGroup);
    wheels.push(wGroup);
  }

  const boundingBox = new THREE.Box3();
  let hazardActive = false;

  // Interactive Raycast Hit Proxy (Layer 1)
  const carProxyGeo = trackGeo(new THREE.BoxGeometry(1.9, 1.4, 4.3));
  const carProxyMat = trackMat(new THREE.MeshBasicMaterial({ visible: false }));
  const hitProxy = new THREE.Mesh(carProxyGeo, carProxyMat);
  hitProxy.position.set(0, 0.75, 0);
  hitProxy.layers.set(1);
  hitProxy.userData = {
    type: 'vehicle',
    vehicleId: 'traffic_sedan',
    name: 'Mid-Size Arterial Passenger Sedan',
    role: 'Ambient Corridor Traffic',
    speedKmh: 45.0,
    status: 'TRANSITING',
    sensors: {
      radar: 'Forward Collision Radar (77 GHz)',
      abs: '4-Channel ABS Active',
      esc: 'Electronic Stability Control: ARMED',
      tpms: 'TPMS All 4 Wheels: 33 PSI',
    },
  };
  group.add(hitProxy);

  return {
    group,
    chassisMesh: sedanMesh,
    wheels,
    headlightsMat,
    tailLightsMat,
    hazardBlinkerMat,
    boundingBox,
    hitProxy,
    setHazardBlinkers: (active: boolean) => {
      hazardActive = active;
      if (!active) hazardBlinkerMat.emissiveIntensity = 0.0;
    },
    updateBlinkers: (time: number) => {
      if (hazardActive) {
        hazardBlinkerMat.emissiveIntensity = Math.sin(time * 12) > 0 ? 1.6 : 0.0;
      }
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * 5-part Municipal Streetlight Standard (THREE.Group) grounded at y = 0.
 */
export function createStreetlightStandard(isSoftwareGl: boolean): {
  group: THREE.Group;
  bulbMat: THREE.MeshStandardMaterial;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const metalPoleMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.38,
    metalness: 0.82,
  });
  const hoodMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.55,
    metalness: 0.65,
  });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.35,
    roughness: 0.2,
    metalness: 0.05,
  });
  disposables.push(metalPoleMat, hoodMat, bulbMat);

  // 1. Cast iron Lathe pedestal base
  const basePts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.24, 0),
    new THREE.Vector2(0.22, 0.14),
    new THREE.Vector2(0.14, 0.35),
    new THREE.Vector2(0.11, 0.9),
    new THREE.Vector2(0.08, 0.95),
  ];
  const baseGeo = new THREE.LatheGeometry(basePts, 16);
  const baseMesh = new THREE.Mesh(baseGeo, hoodMat);
  baseMesh.castShadow = !isSoftwareGl;
  group.add(baseMesh);

  // 2. Vertical tapered pole shaft
  const shaftGeo = new THREE.CylinderGeometry(0.055, 0.08, 4.4, 12);
  const shaftMesh = new THREE.Mesh(shaftGeo, metalPoleMat);
  shaftMesh.position.y = 3.1;
  shaftMesh.castShadow = !isSoftwareGl;
  group.add(shaftMesh);

  // 3. Curved TubeGeometry cantilever mast arm reaching over travel lane
  const armCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 5.15, 0),
    new THREE.Vector3(0.45, 5.55, 0),
    new THREE.Vector3(1.25, 5.62, 0),
    new THREE.Vector3(1.75, 5.48, 0),
  ]);
  const armGeo = new THREE.TubeGeometry(armCurve, 14, 0.045, 8, false);
  const armMesh = new THREE.Mesh(armGeo, metalPoleMat);
  armMesh.castShadow = !isSoftwareGl;
  group.add(armMesh);

  // 4. Die-cast luminaire hood
  const hoodGeo = new THREE.BoxGeometry(0.55, 0.11, 0.32);
  const hoodMesh = new THREE.Mesh(hoodGeo, hoodMat);
  hoodMesh.position.set(1.88, 5.48, 0);
  hoodMesh.rotation.z = -0.1;
  group.add(hoodMesh);

  // 5. Warm frosted LED diffuser panel
  const lensGeo = new THREE.BoxGeometry(0.42, 0.04, 0.24);
  const lensMesh = new THREE.Mesh(lensGeo, bulbMat);
  lensMesh.position.set(1.88, 5.41, 0);
  lensMesh.rotation.z = -0.1;
  group.add(lensMesh);

  disposables.push(baseGeo, shaftGeo, armGeo, hoodGeo, lensGeo);

  return {
    group,
    bulbMat,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

function makeSeededPRNG(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Multi-part road distress representation + 4-part weighted survey beacon cone
 * mapped from a live StreetSentry IncidentRecord.
 */
export function createIncidentMarkerGroup(
  incident: IncidentRecord,
  contactShadowTex: THREE.CanvasTexture,
  isSoftwareGl: boolean
): IncidentMarkerHandles {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T) => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T) => {
    disposables.push(m);
    return m;
  };

  const severityScale = 0.68 + incident.severity * 0.14;
  // Four-tier municipal distress severity color classification:
  // Grade 5: Critical Red (0xef4444) | Grade 4: High Orange (0xf97316) | Grade 3: Moderate Amber (0xf59e0b) | Grade 1-2: Low Green (0x10b981)
  const coneColor =
    incident.severity >= 5
      ? 0xef4444
      : incident.severity === 4
      ? 0xf97316
      : incident.severity === 3
      ? 0xf59e0b
      : 0x10b981;

  // Distress patch geometry on pavement surface (y slightly above 0 + polygonOffset)
  const cavityMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x171412,
      roughness: 0.96,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const spallRimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x57534e,
      roughness: 0.9,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );

  // Helper PRNG seeded from incident ID hash
  const seedNum = incident.id.split('').reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) >>> 0, 1024);
  const randD = makeSeededPRNG(seedNum);

  let waterPuddle: THREE.Mesh | undefined;
  const dimensionCallout = new THREE.Group();
  dimensionCallout.name = 'DimensionCallout';
  dimensionCallout.visible = false;
  group.add(dimensionCallout);

  if (incident.damageClass === 'D40') {
    // -------------------------------------------------------------------------
    // D40: Irregular Jagged Pothole Cavity with Fractured Spall Rims & Aggregate
    // -------------------------------------------------------------------------
    const numPts = 14;
    const baseRadius = 0.44 * severityScale;
    const cavityDepth = 0.055 * severityScale;

    // 1. Irregular polygonal cavity contour (no circular primitives)
    const potholeShape = new THREE.Shape();
    const rimCoords: Array<[number, number]> = [];
    for (let p = 0; p < numPts; p++) {
      const angle = (p / numPts) * Math.PI * 2;
      const rJitter = baseRadius * (0.8 + randD() * 0.42);
      const px = Math.cos(angle) * rJitter;
      const pz = Math.sin(angle) * rJitter;
      rimCoords.push([px, pz]);
      if (p === 0) potholeShape.moveTo(px, pz);
      else potholeShape.lineTo(px, pz);
    }
    potholeShape.closePath();

    // Inverted extruded cavity bowl
    const craterGeo = trackGeo(
      new THREE.ExtrudeGeometry(potholeShape, {
        depth: cavityDepth,
        bevelEnabled: true,
        bevelSegments: 2,
        steps: 1,
        bevelSize: 0.04 * severityScale,
        bevelThickness: 0.02 * severityScale,
      })
    );
    craterGeo.rotateX(Math.PI / 2);
    const craterMesh = new THREE.Mesh(craterGeo, cavityMat);
    craterMesh.position.y = -0.005;
    craterMesh.receiveShadow = true;
    group.add(craterMesh);

    // 2. Fractured spall chunks (chipped, broken asphalt pavement debris along rim)
    const debrisMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3f3f46,
        roughness: 0.92,
        metalness: 0.05,
      })
    );
    for (let d = 0; d < 8; d++) {
      const angle = (d / 8) * Math.PI * 2 + randD() * 0.3;
      const dr = baseRadius * (0.95 + randD() * 0.25);
      const debGeo = trackGeo(
        new THREE.BoxGeometry(
          (0.04 + randD() * 0.05) * severityScale,
          (0.015 + randD() * 0.02) * severityScale,
          (0.05 + randD() * 0.07) * severityScale
        )
      );
      const debMesh = new THREE.Mesh(debGeo, debrisMat);
      debMesh.position.set(Math.cos(angle) * dr, 0.008, Math.sin(angle) * dr);
      debMesh.rotation.set(randD() * 0.4, randD() * Math.PI, randD() * 0.4);
      debMesh.castShadow = !isSoftwareGl;
      group.add(debMesh);
    }

    // 3. Exposed crushed granite aggregate stones sitting inside crater floor
    const stoneMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x71717a,
        roughness: 0.96,
        metalness: 0.06,
      })
    );
    for (let s = 0; s < 7; s++) {
      const stoneGeo = trackGeo(new THREE.DodecahedronGeometry((0.028 + randD() * 0.035) * severityScale));
      const stoneMesh = new THREE.Mesh(stoneGeo, stoneMat);
      const sa = s * 0.9 + randD() * 0.4;
      const sr = baseRadius * (0.15 + randD() * 0.45);
      stoneMesh.position.set(Math.cos(sa) * sr, -cavityDepth + 0.012, Math.sin(sa) * sr);
      stoneMesh.rotation.set(randD() * 2, randD() * 2, 0);
      stoneMesh.castShadow = !isSoftwareGl;
      group.add(stoneMesh);
    }

    // 4. Radiating surface stress micro-cracks spreading outward across asphalt
    const crackLineMat = trackMat(new THREE.LineBasicMaterial({ color: 0x18181b }));
    for (let cr = 0; cr < 5; cr++) {
      const startAngle = (cr / 5) * Math.PI * 2 + randD() * 0.4;
      const sx = Math.cos(startAngle) * baseRadius * 0.9;
      const sz = Math.sin(startAngle) * baseRadius * 0.9;
      const crackPts: THREE.Vector3[] = [new THREE.Vector3(sx, 0.008, sz)];
      let curX = sx;
      let curZ = sz;
      for (let seg = 0; seg < 4; seg++) {
        curX += Math.cos(startAngle + (randD() - 0.5) * 0.6) * 0.12 * severityScale;
        curZ += Math.sin(startAngle + (randD() - 0.5) * 0.6) * 0.12 * severityScale;
        crackPts.push(new THREE.Vector3(curX, 0.008, curZ));
      }
      const crackGeo = trackGeo(new THREE.BufferGeometry().setFromPoints(crackPts));
      const crackLine = new THREE.Line(crackGeo, crackLineMat);
      group.add(crackLine);
    }

    // 5. Reflective liquid water puddle surface reflecting sky and streetlights
    const waterGeo = trackGeo(new THREE.CircleGeometry(baseRadius * 0.72, 16));
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x090d16,
        roughness: 0.04,
        metalness: 0.15,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        transparent: true,
        opacity: 0.9,
      })
    );
    waterPuddle = new THREE.Mesh(waterGeo, waterMat);
    waterPuddle.position.y = -cavityDepth * 0.45;
    group.add(waterPuddle);

    // 6. 3D Inspection Caliper Callout (displayed during inspection)
    const calGeo = trackGeo(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-baseRadius, 0.14, 0),
        new THREE.Vector3(baseRadius, 0.14, 0),
        new THREE.Vector3(0, 0.14, 0),
        new THREE.Vector3(0, -cavityDepth, 0),
      ])
    );
    const calMat = trackMat(new THREE.LineBasicMaterial({ color: 0x38bdf8, linewidth: 2 }));
    dimensionCallout.add(new THREE.LineSegments(calGeo, calMat));

  } else if (incident.damageClass === 'D20') {
    // -------------------------------------------------------------------------
    // D20: Interconnected Polygonal Alligator Fatigue Crack Web & Rutting Trough
    // -------------------------------------------------------------------------
    // Subtle wheel-path compaction subsidence tray
    const subsidenceGeo = trackGeo(
      new THREE.CylinderGeometry(0.85 * severityScale, 0.95 * severityScale, 0.016, 16)
    );
    const subsidence = new THREE.Mesh(subsidenceGeo, cavityMat);
    subsidence.position.y = 0.005;
    group.add(subsidence);

    // 16 branching crack fissure bars forming interconnected polygonal cells
    const crackBarMat = cavityMat;
    const barGeo = trackGeo(new THREE.BoxGeometry(0.38 * severityScale, 0.016, 0.042));
    const cellNodes = [
      { x: 0, z: 0, ang: 0.35 },
      { x: 0.22, z: 0.18, ang: 1.25 },
      { x: -0.24, z: 0.22, ang: -0.9 },
      { x: 0.21, z: -0.25, ang: -1.4 },
      { x: -0.22, z: -0.21, ang: 0.75 },
      { x: 0.42, z: 0.03, ang: 2.2 },
      { x: -0.45, z: 0.05, ang: -2.4 },
      { x: 0.06, z: 0.38, ang: -0.45 },
      { x: -0.09, z: -0.41, ang: 1.5 },
      { x: 0.36, z: 0.28, ang: -0.8 },
      { x: -0.38, z: 0.31, ang: 0.95 },
      { x: 0.34, z: -0.32, ang: 0.4 },
      { x: -0.35, z: -0.35, ang: -0.6 },
    ];
    cellNodes.forEach((c) => {
      const m = new THREE.Mesh(barGeo, crackBarMat);
      m.position.set(c.x * severityScale, 0.014, c.z * severityScale);
      m.rotation.y = c.ang;
      group.add(m);
    });

  } else if (incident.damageClass === 'D44') {
    // -------------------------------------------------------------------------
    // D44: Worn, Abraded Pedestrian Marking Stripes with Paint Chipping
    // -------------------------------------------------------------------------
    const stripeGeo = trackGeo(new THREE.BoxGeometry(0.36, 0.014, 1.45));
    const fadedMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xa8a29e,
        roughness: 0.88,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    for (const dx of [-0.5, 0.0, 0.5]) {
      const bar = new THREE.Mesh(stripeGeo, fadedMat);
      bar.position.set(dx, 0.012, 0);
      group.add(bar);
    }

  } else {
    // -------------------------------------------------------------------------
    // D00 / D10: Meandering Linear Crack Seam with Branch Micro-Fissures
    // -------------------------------------------------------------------------
    const isTransverse = incident.damageClass === 'D10';
    const mainLen = 0.48 * severityScale;
    const segGeo = trackGeo(new THREE.BoxGeometry(0.06, 0.018, mainLen));
    const subSegGeo = trackGeo(new THREE.BoxGeometry(0.038, 0.016, mainLen * 0.55));

    const crackGroup = new THREE.Group();
    if (isTransverse) crackGroup.rotation.y = Math.PI / 2;

    const segments = [
      { z: -0.65 * severityScale, x: -0.02, ang: 0.12 },
      { z: -0.22 * severityScale, x: 0.03, ang: -0.09 },
      { z: 0.22 * severityScale, x: -0.04, ang: 0.18 },
      { z: 0.65 * severityScale, x: 0.02, ang: -0.14 },
    ];
    segments.forEach((s) => {
      const m = new THREE.Mesh(segGeo, cavityMat);
      m.position.set(s.x, 0.014, s.z);
      m.rotation.y = s.ang;
      crackGroup.add(m);
    });

    // Secondary radiating branch cracks
    const b1 = new THREE.Mesh(subSegGeo, cavityMat);
    b1.position.set(0.12, 0.014, -0.18);
    b1.rotation.y = 0.82;
    const b2 = new THREE.Mesh(subSegGeo, cavityMat);
    b2.position.set(-0.14, 0.014, 0.24);
    b2.rotation.y = -0.92;
    crackGroup.add(b1, b2);

    group.add(crackGroup);
  }

  // =========================================================================
  // Non-Obstructive Ground-Aligned Survey Marker Badge
  // Centered directly on the defect perimeter with realistic metallic datum finish
  // =========================================================================
  const overlayBadge = new THREE.Group();
  overlayBadge.name = 'DefectOverlayBadge';
  overlayBadge.position.set(0, 0, 0);
  group.add(overlayBadge);

  // Soft contact shadow
  const shadowPlaneGeo = trackGeo(new THREE.PlaneGeometry(0.7, 0.7));
  shadowPlaneGeo.rotateX(-Math.PI / 2);
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.45,
    })
  );
  const badgeShadow = new THREE.Mesh(shadowPlaneGeo, shadowMat);
  badgeShadow.position.y = 0.012;
  overlayBadge.add(badgeShadow);

  // Ground-aligned metallic municipal survey disc
  const discGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.2, 0.025, 18));
  const discMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.35,
      metalness: 0.85,
    })
  );
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.position.y = 0.018;
  disc.castShadow = !isSoftwareGl;
  overlayBadge.add(disc);

  // Severity color-coded core lens (realistic optical reflector stud)
  const coreLensMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: coneColor,
      emissive: coneColor,
      emissiveIntensity: 0.22,
      roughness: 0.3,
      metalness: 0.4,
    })
  );
  const coreLensGeo = trackGeo(new THREE.CylinderGeometry(0.1, 0.1, 0.035, 16));
  const coreLens = new THREE.Mesh(coreLensGeo, coreLensMat);
  coreLens.position.y = 0.024;
  overlayBadge.add(coreLens);

  // Floating survey target halo ring (lights up when selected)
  const beaconRingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: coneColor,
      emissive: coneColor,
      emissiveIntensity: 0.35,
      roughness: 0.3,
      metalness: 0.4,
    })
  );
  const ringGeo = trackGeo(new THREE.TorusGeometry(0.48, 0.018, 10, 32));
  ringGeo.rotateX(Math.PI / 2);
  const ring = new THREE.Mesh(ringGeo, beaconRingMat);
  ring.position.set(0, 0.025, 0); // Centers cleanly on the defect
  group.add(ring);

  // Invisible raycast collision proxy on Layer 1 for crisp clicking without slow multi-mesh picking
  const proxyGeo = trackGeo(new THREE.CylinderGeometry(0.95, 0.95, 1.25, 10));
  const proxyMat = trackMat(new THREE.MeshBasicMaterial({ visible: false }));
  const hitProxy = new THREE.Mesh(proxyGeo, proxyMat);
  hitProxy.position.set(0, 0.6, 0);
  hitProxy.layers.set(1);
  hitProxy.userData.incidentId = incident.id;
  group.add(hitProxy);

  return {
    group,
    hitProxy,
    beaconRingMat,
    overlayBadge,
    waterPuddle,
    dimensionCallout,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/**
 * Photorealistic Crash & Accident Effects System
 * Manages high-velocity collision sparks, radiator steam/smoke puffs, and dynamic tire skid marks.
 */
export interface CrashEffectsHandles {
  group: THREE.Group;
  triggerImpact: (pos: THREE.Vector3, impactSpeedKmh: number) => void;
  addSkidSegment: (leftTirePos: THREE.Vector3, rightTirePos: THREE.Vector3) => void;
  clearSkidMarks: () => void;
  reset: () => void;
  update: (dt: number) => void;
  dispose: () => void;
}

export function createCrashEffectsGroup(): CrashEffectsHandles {
  const group = new THREE.Group();
  group.name = 'StreetSentryCrashEffects';

  const disposables: Array<{ dispose: () => void }> = [];
  const trackMat = <T extends THREE.Material>(m: T) => {
    disposables.push(m);
    return m;
  };
  const trackGeo = <T extends THREE.BufferGeometry>(g: T) => {
    disposables.push(g);
    return g;
  };

  // 1. Collision Sparks (bright high-speed orange/yellow friction flecks)
  const sparkCount = 80;
  const sparkGeo = trackGeo(new THREE.BufferGeometry());
  const sparkPositions = new Float32Array(sparkCount * 3);
  const sparkVelocities = new Float32Array(sparkCount * 3);
  const sparkLife = new Float32Array(sparkCount);
  const sparkMaxLife = new Float32Array(sparkCount);

  for (let i = 0; i < sparkCount; i++) {
    sparkPositions[i * 3] = 0;
    sparkPositions[i * 3 + 1] = -100;
    sparkPositions[i * 3 + 2] = 0;
    sparkLife[i] = 0;
    sparkMaxLife[i] = 1.0;
  }
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));

  const sparkMat = trackMat(
    new THREE.PointsMaterial({
      color: 0xf59e0b,
      size: 0.18,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
  group.add(sparkPoints);

  // 2. Radiator Steam & Crash Smoke Puffs
  const smokeCount = 45;
  const smokeGeo = trackGeo(new THREE.BufferGeometry());
  const smokePositions = new Float32Array(smokeCount * 3);
  const smokeVelocities = new Float32Array(smokeCount * 3);
  const smokeLife = new Float32Array(smokeCount);
  const smokeMaxLife = new Float32Array(smokeCount);

  for (let i = 0; i < smokeCount; i++) {
    smokePositions[i * 3] = 0;
    smokePositions[i * 3 + 1] = -100;
    smokePositions[i * 3 + 2] = 0;
    smokeLife[i] = 0;
    smokeMaxLife[i] = 2.0;
  }
  smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePositions, 3));

  const smokeMat = trackMat(
    new THREE.PointsMaterial({
      color: 0xd4d4d8,
      size: 0.75,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    })
  );
  const smokePoints = new THREE.Points(smokeGeo, smokeMat);
  group.add(smokePoints);

  // 3. Dynamic Asphalt Tire Skid Marks Pool (pre-allocated quads laid on road surface)
  const maxSkidMarks = 80;
  const skidQuads: THREE.Mesh[] = [];
  const skidQuadGeo = trackGeo(new THREE.PlaneGeometry(0.24, 0.72));
  skidQuadGeo.rotateX(-Math.PI / 2);
  const skidQuadMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x111111,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    })
  );

  for (let i = 0; i < maxSkidMarks; i++) {
    const q = new THREE.Mesh(skidQuadGeo, skidQuadMat);
    q.position.set(0, -100, 0);
    q.visible = false;
    group.add(q);
    skidQuads.push(q);
  }
  let skidIndex = 0;

  let activeSparks = false;
  let activeSmoke = false;

  return {
    group,
    triggerImpact: (pos: THREE.Vector3, impactSpeedKmh: number) => {
      const spdFactor = Math.min(2.5, Math.max(0.8, impactSpeedKmh / 45.0));

      // Burst collision sparks
      for (let i = 0; i < sparkCount; i++) {
        sparkPositions[i * 3] = pos.x + (Math.random() - 0.5) * 0.4;
        sparkPositions[i * 3 + 1] = Math.max(0.15, pos.y + (Math.random() - 0.5) * 0.3);
        sparkPositions[i * 3 + 2] = pos.z + (Math.random() - 0.5) * 0.4;

        const theta = Math.random() * Math.PI * 2;
        const phi = Math.random() * Math.PI * 0.5; // upward cone
        const speed = (4.0 + Math.random() * 8.0) * spdFactor;

        sparkVelocities[i * 3] = Math.cos(theta) * Math.sin(phi) * speed;
        sparkVelocities[i * 3 + 1] = Math.cos(phi) * speed + 2.5;
        sparkVelocities[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * speed;

        sparkLife[i] = 0;
        sparkMaxLife[i] = 0.6 + Math.random() * 0.8;
      }
      sparkGeo.attributes.position.needsUpdate = true;
      activeSparks = true;

      // Billow radiator vapor & smoke
      for (let i = 0; i < smokeCount; i++) {
        smokePositions[i * 3] = pos.x + (Math.random() - 0.5) * 0.6;
        smokePositions[i * 3 + 1] = pos.y + Math.random() * 0.4;
        smokePositions[i * 3 + 2] = pos.z + (Math.random() - 0.5) * 0.6;

        smokeVelocities[i * 3] = (Math.random() - 0.5) * 1.5;
        smokeVelocities[i * 3 + 1] = 1.2 + Math.random() * 2.2;
        smokeVelocities[i * 3 + 2] = (Math.random() - 0.5) * 1.5;

        smokeLife[i] = 0;
        smokeMaxLife[i] = 1.2 + Math.random() * 1.8;
      }
      smokeGeo.attributes.position.needsUpdate = true;
      activeSmoke = true;
    },

    addSkidSegment: (leftTirePos: THREE.Vector3, rightTirePos: THREE.Vector3) => {
      if (skidIndex < maxSkidMarks - 1) {
        const q1 = skidQuads[skidIndex++];
        q1.position.set(leftTirePos.x, 0.015, leftTirePos.z);
        q1.rotation.y = 0;
        q1.visible = true;

        const q2 = skidQuads[skidIndex++];
        q2.position.set(rightTirePos.x, 0.015, rightTirePos.z);
        q2.rotation.y = 0;
        q2.visible = true;
      }
    },

    clearSkidMarks: () => {
      for (const q of skidQuads) {
        q.visible = false;
        q.position.y = -100;
      }
      skidIndex = 0;
    },

    reset: () => {
      activeSparks = false;
      activeSmoke = false;
      for (let i = 0; i < sparkCount; i++) {
        sparkPositions[i * 3 + 1] = -100;
        sparkLife[i] = 0;
      }
      for (let i = 0; i < smokeCount; i++) {
        smokePositions[i * 3 + 1] = -100;
        smokeLife[i] = 0;
      }
      sparkGeo.attributes.position.needsUpdate = true;
      smokeGeo.attributes.position.needsUpdate = true;
      for (const q of skidQuads) {
        q.visible = false;
        q.position.y = -100;
      }
      skidIndex = 0;
    },

    update: (dt: number) => {
      if (activeSparks) {
        let livingSparks = 0;
        for (let i = 0; i < sparkCount; i++) {
          if (sparkLife[i] < sparkMaxLife[i]) {
            sparkLife[i] += dt;
            livingSparks++;

            // Gravity
            sparkVelocities[i * 3 + 1] -= 16.0 * dt;

            // Integration
            sparkPositions[i * 3] += sparkVelocities[i * 3] * dt;
            sparkPositions[i * 3 + 1] += sparkVelocities[i * 3 + 1] * dt;
            sparkPositions[i * 3 + 2] += sparkVelocities[i * 3 + 2] * dt;

            // Ground bounce
            if (sparkPositions[i * 3 + 1] < 0.02) {
              sparkPositions[i * 3 + 1] = 0.02;
              sparkVelocities[i * 3 + 1] *= -0.45;
              sparkVelocities[i * 3] *= 0.7;
              sparkVelocities[i * 3 + 2] *= 0.7;
            }
          } else {
            sparkPositions[i * 3 + 1] = -100;
          }
        }
        sparkGeo.attributes.position.needsUpdate = true;
        if (livingSparks === 0) activeSparks = false;
      }

      if (activeSmoke) {
        let livingSmoke = 0;
        for (let i = 0; i < smokeCount; i++) {
          if (smokeLife[i] < smokeMaxLife[i]) {
            smokeLife[i] += dt;
            livingSmoke++;

            // Rises gently
            smokePositions[i * 3] += smokeVelocities[i * 3] * dt;
            smokePositions[i * 3 + 1] += smokeVelocities[i * 3 + 1] * dt;
            smokePositions[i * 3 + 2] += smokeVelocities[i * 3 + 2] * dt;

            // Drag
            smokeVelocities[i * 3] *= 0.96;
            smokeVelocities[i * 3 + 2] *= 0.96;
          } else {
            smokePositions[i * 3 + 1] = -100;
          }
        }
        smokeGeo.attributes.position.needsUpdate = true;
        if (livingSmoke === 0) activeSmoke = false;
      }
    },

    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

/**
 * Standard Roadside Safety Cone / Breakdown Hazard Marker
 */
export function createTrafficCone(isSoftwareGl: boolean): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const orangeMat = new THREE.MeshStandardMaterial({
    color: 0xea580c,
    roughness: 0.4,
    metalness: 0.1,
  });
  const whiteBandMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.3,
    metalness: 0.2,
  });
  const blackBaseMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.85,
    metalness: 0.05,
  });
  disposables.push(orangeMat, whiteBandMat, blackBaseMat);

  // Square rubber base
  const baseGeo = new THREE.BoxGeometry(0.42, 0.04, 0.42);
  const baseMesh = new THREE.Mesh(baseGeo, blackBaseMat);
  baseMesh.position.y = 0.02;
  baseMesh.castShadow = !isSoftwareGl;
  group.add(baseMesh);

  // Main conical body
  const coneGeo = new THREE.ConeGeometry(0.16, 0.62, 16);
  const coneMesh = new THREE.Mesh(coneGeo, orangeMat);
  coneMesh.position.y = 0.34;
  coneMesh.castShadow = !isSoftwareGl;
  group.add(coneMesh);

  // Reflective white band
  const bandGeo = new THREE.CylinderGeometry(0.09, 0.11, 0.12, 16);
  const bandMesh = new THREE.Mesh(bandGeo, whiteBandMat);
  bandMesh.position.y = 0.32;
  group.add(bandMesh);

  return {
    group,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
