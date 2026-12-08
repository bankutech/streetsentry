import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { AlertTriangle, Camera, RotateCcw, View } from './icons';

interface DefectBeacon {
  id: string;
  name: string;
  code: string;
  severity: number;
  priority: number;
  position: [number, number, number];
  color: number;
}

const DEFECT_BEACONS: DefectBeacon[] = [
  {
    id: 'DEF-01',
    name: 'Severe Pothole Cavity',
    code: 'D40',
    severity: 5,
    priority: 91.4,
    position: [1.8, 0.1, -4],
    color: 0xe11d48, // Rose
  },
  {
    id: 'DEF-02',
    name: 'Alligator Fatigue Cracking',
    code: 'D20',
    severity: 4,
    priority: 82.6,
    position: [-1.6, 0.05, 3],
    color: 0xd97706, // Amber
  },
  {
    id: 'DEF-03',
    name: 'Longitudinal Wheelpath Crack',
    code: 'D00',
    severity: 3,
    priority: 68.2,
    position: [0.3, 0.05, 8],
    color: 0x2563eb, // Blue
  },
];

export const HeroRoad3D: React.FC<{
  onSelectDefect?: (code: string) => void;
  onExploreFullTwin?: () => void;
}> = ({ onSelectDefect, onExploreFullTwin }) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [activeDefect, setActiveDefect] = useState<DefectBeacon>(DEFECT_BEACONS[0]);
  const [viewMode, setViewMode] = useState<'3d' | 'photo'>('3d');
  const [webGlSupported, setWebGlSupported] = useState(true);
  const [hoverCoords, setHoverCoords] = useState<{ station: string; offset: string } | null>({
    station: 'CH 12+180',
    offset: '+1.8m',
  });

  useEffect(() => {
    if (viewMode !== '3d') return;
    const container = mountRef.current;
    if (!container) return;

    // Detect WebGL
    try {
      const testCanvas = document.createElement('canvas');
      const gl = testCanvas.getContext('webgl') || testCanvas.getContext('experimental-webgl');
      if (!gl) {
        setWebGlSupported(false);
        setViewMode('photo');
        return;
      }
    } catch {
      setWebGlSupported(false);
      setViewMode('photo');
      return;
    }

    const width = container.clientWidth || 600;
    const height = container.clientHeight || 380;

    // 1. Scene, Camera, Renderer
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf6f4ed); // Warm paper tint
    scene.fog = new THREE.FogExp2(0xf6f4ed, 0.028);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.5, 120);
    camera.position.set(11, 7.5, 13);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.tabIndex = -1;
    renderer.domElement.setAttribute('role', 'img');
    renderer.domElement.setAttribute('aria-label', 'Interactive 3D municipal road corridor inspection');
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2 - 0.06; // Prevent looking below road
    controls.minDistance = 6;
    controls.maxDistance = 28;
    controls.target.set(0, 0.4, 1);
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.6;

    // 2. Lighting System
    const ambientLight = new THREE.AmbientLight(0xfffbeb, 0.85);
    scene.add(ambientLight);

    const sunLight = new THREE.DirectionalLight(0xfff7ed, 1.6);
    sunLight.position.set(15, 20, 10);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 1024;
    sunLight.shadow.mapSize.height = 1024;
    sunLight.shadow.camera.near = 0.5;
    sunLight.shadow.camera.far = 40;
    sunLight.shadow.camera.left = -12;
    sunLight.shadow.camera.right = 12;
    sunLight.shadow.camera.top = 12;
    sunLight.shadow.camera.bottom = -12;
    scene.add(sunLight);

    // Warm street luminaire light
    const streetLight = new THREE.PointLight(0xfef08a, 1.4, 18);
    streetLight.position.set(-4.2, 5.2, 0);
    scene.add(streetLight);

    // 3. Ground & Road Geometry
    const roadGroup = new THREE.Group();

    // Asphalt Main Roadbed (Length: 36m, Width: 7.2m)
    const roadGeo = new THREE.PlaneGeometry(7.6, 36, 32, 64);
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x292524, // Warm asphalt charcoal
      roughness: 0.92,
      metalness: 0.08,
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.rotation.x = -Math.PI / 2;
    roadMesh.receiveShadow = true;
    roadGroup.add(roadMesh);

    // Double Yellow Centerline
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const cLineGeo1 = new THREE.PlaneGeometry(0.12, 34);
    const cLine1 = new THREE.Mesh(cLineGeo1, lineMat);
    cLine1.rotation.x = -Math.PI / 2;
    cLine1.position.set(-0.1, 0.015, 0);
    roadGroup.add(cLine1);

    const cLineGeo2 = new THREE.PlaneGeometry(0.12, 34);
    const cLine2 = new THREE.Mesh(cLineGeo2, lineMat);
    cLine2.rotation.x = -Math.PI / 2;
    cLine2.position.set(0.1, 0.015, 0);
    roadGroup.add(cLine2);

    // White Edge Markings
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const eLineLeft = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 34), edgeMat);
    eLineLeft.rotation.x = -Math.PI / 2;
    eLineLeft.position.set(-3.4, 0.015, 0);
    roadGroup.add(eLineLeft);

    const eLineRight = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 34), edgeMat);
    eLineRight.rotation.x = -Math.PI / 2;
    eLineRight.position.set(3.4, 0.015, 0);
    roadGroup.add(eLineRight);

    // Concrete Curbs & Sidewalks
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xd6cfbe, roughness: 0.85 });
    const walkMat = new THREE.MeshStandardMaterial({ color: 0xe7dfd1, roughness: 0.9 });

    // Left Sidewalk
    const leftWalk = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.22, 36), walkMat);
    leftWalk.position.set(-5.2, 0.11, 0);
    leftWalk.receiveShadow = true;
    roadGroup.add(leftWalk);

    // Right Sidewalk
    const rightWalk = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.22, 36), walkMat);
    rightWalk.position.set(5.2, 0.11, 0);
    rightWalk.receiveShadow = true;
    roadGroup.add(rightWalk);

    // Curbs
    const leftCurb = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.26, 36), curbMat);
    leftCurb.position.set(-3.7, 0.13, 0);
    leftCurb.receiveShadow = true;
    leftCurb.castShadow = true;
    roadGroup.add(leftCurb);

    const rightCurb = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.26, 36), curbMat);
    rightCurb.position.set(3.7, 0.13, 0);
    rightCurb.receiveShadow = true;
    rightCurb.castShadow = true;
    roadGroup.add(rightCurb);

    // 4. Urban Buildings & Infrastructure Elements
    const buildingMat = new THREE.MeshStandardMaterial({ color: 0xdfd6c5, roughness: 0.8 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.3, metalness: 0.6 });

    // Stylized building blocks along perimeter
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(4.5, 7.5, 9), buildingMat);
    b1.position.set(-9.5, 3.75, -8);
    b1.castShadow = true;
    b1.receiveShadow = true;
    roadGroup.add(b1);

    const b2 = new THREE.Mesh(new THREE.BoxGeometry(4.5, 9.2, 11), buildingMat);
    b2.position.set(9.5, 4.6, 2);
    b2.castShadow = true;
    b2.receiveShadow = true;
    roadGroup.add(b2);

    const b3 = new THREE.Mesh(new THREE.BoxGeometry(4.5, 6.0, 8), buildingMat);
    b3.position.set(-9.5, 3.0, 6);
    b3.castShadow = true;
    b3.receiveShadow = true;
    roadGroup.add(b3);

    // Streetlight Poles
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.3 });
    for (let z = -12; z <= 12; z += 12) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 4.8), poleMat);
      pole.position.set(-4.2, 2.4, z);
      pole.castShadow = true;
      roadGroup.add(pole);

      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.2), poleMat);
      arm.rotation.z = Math.PI / 3;
      arm.position.set(-3.8, 4.7, z);
      roadGroup.add(arm);

      const lampHead = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.2), poleMat);
      lampHead.position.set(-3.3, 4.9, z);
      roadGroup.add(lampHead);
    }

    // Roadside Planter Trees
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 });
    const foliageMat = new THREE.MeshStandardMaterial({ color: 0x2d4a3e, roughness: 0.8 });
    for (const z of [-10, 0, 10]) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 1.4), trunkMat);
      trunk.position.set(5.2, 0.7, z);
      trunk.castShadow = true;
      roadGroup.add(trunk);

      const foliage = new THREE.Mesh(new THREE.DodecahedronGeometry(0.85, 1), foliageMat);
      foliage.position.set(5.2, 1.8, z);
      foliage.castShadow = true;
      roadGroup.add(foliage);
    }

    // 5. Municipal Survey Van
    const vanGroup = new THREE.Group();
    const vanBody = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 1.1, 3.2),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.4, roughness: 0.4 })
    );
    vanBody.position.y = 0.85;
    vanBody.castShadow = true;
    vanGroup.add(vanBody);

    const vanCab = new THREE.Mesh(
      new THREE.BoxGeometry(1.58, 0.7, 1.4),
      new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.2, roughness: 0.3 })
    );
    vanCab.position.set(0, 1.4, 0.4);
    vanCab.castShadow = true;
    vanGroup.add(vanCab);

    // Amber survey beacon on roof
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.18),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b })
    );
    beacon.position.set(0, 1.85, 0.4);
    vanGroup.add(beacon);

    // Wheels
    const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.2, 16);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.9 });
    const w1 = new THREE.Mesh(wheelGeo, wheelMat);
    w1.rotation.z = Math.PI / 2;
    w1.position.set(-0.85, 0.28, 0.9);
    vanGroup.add(w1);
    const w2 = new THREE.Mesh(wheelGeo, wheelMat);
    w2.rotation.z = Math.PI / 2;
    w2.position.set(0.85, 0.28, 0.9);
    vanGroup.add(w2);
    const w3 = new THREE.Mesh(wheelGeo, wheelMat);
    w3.rotation.z = Math.PI / 2;
    w3.position.set(-0.85, 0.28, -0.9);
    vanGroup.add(w3);
    const w4 = new THREE.Mesh(wheelGeo, wheelMat);
    w4.rotation.z = Math.PI / 2;
    w4.position.set(0.85, 0.28, -0.9);
    vanGroup.add(w4);

    vanGroup.position.set(-1.8, 0, -8);
    roadGroup.add(vanGroup);

    // Van Headlight Illumination Patch (Soft forward light sweep)
    const headlightMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const headlightBeam = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 6.2), headlightMat);
    headlightBeam.rotation.x = -Math.PI / 2;
    headlightBeam.position.set(-1.8, 0.02, -3.8);
    roadGroup.add(headlightBeam);

    // Mobile LiDAR Survey Laser Sweep Beam (Green inspection scanline)
    const lidarGeo = new THREE.PlaneGeometry(7.6, 0.26);
    const lidarMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const lidarBeam = new THREE.Mesh(lidarGeo, lidarMat);
    lidarBeam.rotation.x = -Math.PI / 2;
    lidarBeam.position.set(0, 0.03, 0);
    roadGroup.add(lidarBeam);

    const lidarLine = new THREE.Mesh(
      new THREE.PlaneGeometry(7.6, 0.04),
      new THREE.MeshBasicMaterial({ color: 0x6ee7b7, side: THREE.DoubleSide })
    );
    lidarLine.rotation.x = -Math.PI / 2;
    lidarLine.position.set(0, 0.035, 0);
    roadGroup.add(lidarLine);

    // 6. Interactive Defect Beacons (Clickable/Hoverable with Sonar Wave Rings)
    const beaconMeshes: Array<{
      mesh: THREE.Mesh;
      halo: THREE.Mesh;
      sonar: THREE.Mesh;
      defect: DefectBeacon;
    }> = [];

    DEFECT_BEACONS.forEach((def) => {
      // Pin stem
      const pinMat = new THREE.MeshStandardMaterial({
        color: def.color,
        roughness: 0.2,
        metalness: 0.8,
        emissive: def.color,
        emissiveIntensity: 0.35,
      });

      const pinHead = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 16), pinMat);
      pinHead.position.set(def.position[0], def.position[1] + 1.2, def.position[2]);
      pinHead.castShadow = true;
      pinHead.userData = { defect: def };
      roadGroup.add(pinHead);

      const pinNeedle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.01, 1.2), pinMat);
      pinNeedle.position.set(def.position[0], def.position[1] + 0.6, def.position[2]);
      roadGroup.add(pinNeedle);

      // Pulsing Base Ground Ring
      const ringGeo = new THREE.RingGeometry(0.25, 0.45, 24);
      const ringMat = new THREE.MeshBasicMaterial({
        color: def.color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.75,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(def.position[0], def.position[1] + 0.02, def.position[2]);
      roadGroup.add(ring);

      // Expanding Radar Sonar Ripple Ring
      const sonarGeo = new THREE.RingGeometry(0.26, 0.36, 32);
      const sonarMat = new THREE.MeshBasicMaterial({
        color: def.color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.65,
      });
      const sonarRing = new THREE.Mesh(sonarGeo, sonarMat);
      sonarRing.rotation.x = -Math.PI / 2;
      sonarRing.position.set(def.position[0], def.position[1] + 0.025, def.position[2]);
      roadGroup.add(sonarRing);

      beaconMeshes.push({ mesh: pinHead, halo: ring, sonar: sonarRing, defect: def });
    });

    scene.add(roadGroup);

    // 7. Raycaster for Interaction
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    const onPointerMove = (event: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(mouse, camera);
      const intersectsBeacons = raycaster.intersectObjects(beaconMeshes.map((b) => b.mesh));

      if (intersectsBeacons.length > 0) {
        renderer.domElement.style.cursor = 'pointer';
      } else {
        renderer.domElement.style.cursor = 'grab';
        // Intersect road mesh for live coordinate telemetry
        const intersectsRoad = raycaster.intersectObject(roadMesh);
        if (intersectsRoad.length > 0) {
          const pt = intersectsRoad[0].point;
          const chainage = Math.round((pt.z + 18) * 10);
          const offset = pt.x.toFixed(1);
          setHoverCoords({
            station: `CH 12+${chainage.toString().padStart(3, '0')}`,
            offset: `${pt.x > 0 ? '+' : ''}${offset}m`,
          });
        }
      }
    };

    const onPointerDown = (event: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(mouse, camera);
      const intersects = raycaster.intersectObjects(beaconMeshes.map((b) => b.mesh));

      if (intersects.length > 0) {
        const hit = intersects[0].object.userData.defect as DefectBeacon | undefined;
        if (hit) {
          setActiveDefect(hit);
          if (onSelectDefect) onSelectDefect(hit.code);
        }
      }
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);

    // 8. Animation Loop
    let animId = 0;
    const timer = new THREE.Timer();

    const animate = (timestamp: number) => {
      animId = requestAnimationFrame(animate);
      timer.update(timestamp);
      const elapsed = timer.getElapsed();

      // Gentle pulsing of beacon rings and expanding radar sonar ripples
      beaconMeshes.forEach((b, idx) => {
        const s = 1 + 0.22 * Math.sin(elapsed * 3.5 + idx * 1.5);
        b.halo.scale.set(s, s, 1);
        b.mesh.position.y = b.defect.position[1] + 1.2 + 0.08 * Math.sin(elapsed * 2.5 + idx);

        // Sonar expanding wave calculation
        const cycle = ((elapsed * 1.3 + idx * 0.6) % 2.0) / 2.0; // 0 to 1
        const waveScale = 1.0 + cycle * 3.4;
        b.sonar.scale.set(waveScale, waveScale, 1);
        (b.sonar.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.7 * (1 - cycle));
      });

      // Animate LiDAR road survey laser sweeping continuously along corridor
      const scanZ = Math.sin(elapsed * 0.65) * 15.5;
      lidarBeam.position.z = scanZ;
      lidarLine.position.z = scanZ;

      controls.update();
      renderer.render(scene, camera);
    };

    animate(performance.now());

    // 9. Resize Handling
    const handleResize = () => {
      if (!container) return;
      const nw = container.clientWidth || 600;
      const nh = container.clientHeight || 380;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };

    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      // Clean up all scene meshes, geometries, and materials to prevent WebGL memory leaks
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else if (obj.material) {
            obj.material.dispose();
          }
        }
      });
      renderer.dispose();
      controls.dispose();
    };
  }, [viewMode]);

  return (
    <div className="canva-docket p-3.5 relative overflow-hidden group">
      <div className="canva-tape" aria-hidden="true" />
      <div className="canva-tape-ochre" aria-hidden="true" />
      <div className="canva-pin" aria-hidden="true" />

      {/* Top Telemetry & View Mode Toggles */}
      <div className="flex items-center justify-between pb-2 text-[11px] font-mono border-b border-[#e5dec0]">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-none bg-emerald-600 animate-pulse" />
          <span className="font-semibold text-stone-800">BBMP URBAN ARTERIAL DIGITAL TWIN</span>
          <span className="text-stone-400">· 64M CORRIDOR</span>
        </div>
        <div className="flex items-center gap-1 bg-[#f7f3ea] p-0.5 rounded border border-[#e2d8c3]">
          <button
            type="button"
            onClick={() => setViewMode('3d')}
            className={`px-2 py-0.5 rounded transition-colors ${
              viewMode === '3d' ? 'bg-stone-900 text-white font-medium' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            3D Twin
          </button>
          <button
            type="button"
            onClick={() => setViewMode('photo')}
            className={`px-2 py-0.5 rounded transition-colors ${
              viewMode === 'photo' ? 'bg-stone-900 text-white font-medium' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Survey Photo
          </button>
        </div>
      </div>

      {/* Main Viewport Container */}
      <div className="relative rounded overflow-hidden border border-stone-300 bg-[#f6f4ed] aspect-[16/10] mt-2.5">
        {viewMode === '3d' && webGlSupported ? (
          <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
        ) : (
          <div className="w-full h-full relative">
            <img
              src="/src/assets/images/landing_civic_corridor_1794998042609.jpg"
              alt="Municipal road engineering crew surveying an urban arterial street corridor at dawn"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-stone-950/20" />
            <div className="absolute top-3 left-3 bg-black/70 text-white px-2.5 py-1 rounded text-xs font-mono">
              STATION 0+18 · DAWN ARTERIAL SURVEY
            </div>
          </div>
        )}

        {/* Selected Defect HUD Overlay (Solid architectural surface, zero liquid blur, zero shadow) */}
        <div className="absolute bottom-3 left-3 right-3 sm:right-auto bg-[#fcfbf8] border border-stone-300 rounded-none p-2.5 text-xs space-y-1.5 max-w-xs pointer-events-auto">
          <div className="flex items-center justify-between gap-3">
            <span className="canva-stamp border-stone-400 text-stone-800 bg-[#f7f3ea] text-[9px] py-0.5 px-1.5">
              BEACON {activeDefect.id} · {activeDefect.code}
            </span>
            <span className="font-mono font-bold text-amber-900 text-[11px] bg-amber-50 px-1.5 py-0.5 rounded-none border border-amber-200">
              P={activeDefect.priority}
            </span>
          </div>
          <div className="font-semibold text-stone-900 text-xs">{activeDefect.name}</div>
          <div className="flex items-center justify-between text-[11px] text-stone-500 pt-0.5">
            <span>Severity: {activeDefect.severity}/5</span>
            {onExploreFullTwin && (
              <button
                type="button"
                onClick={onExploreFullTwin}
                className="text-blue-700 hover:text-blue-900 font-medium underline inline-flex items-center gap-0.5"
              >
                Inspect Full Twin &rarr;
              </button>
            )}
          </div>
        </div>

        {/* Interactive Discovery Hint & Real-Time Telemetry Readout */}
        {viewMode === '3d' && (
          <div className="absolute top-2.5 right-2.5 flex items-center gap-2 pointer-events-none">
            {hoverCoords && (
              <span className="hidden sm:inline-flex bg-[#fcfbf8] border border-stone-300 text-stone-800 text-[10px] font-mono px-2 py-0.5 rounded-none">
                {hoverCoords.station} · {hoverCoords.offset}
              </span>
            )}
            <span className="bg-stone-900 text-white text-[10px] font-mono px-2 py-0.5 rounded-none">
              DRAG TO ROTATE · CLICK BEACONS
            </span>
          </div>
        )}
      </div>

      {/* Bottom Photographic Docket Metadata */}
      <div className="pt-2.5 px-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-600">
        <span className="font-editorial italic font-medium text-stone-800 text-xs">
          Figure 1.0: MG Road Arterial Digital Twin (Station 0+00 to 0+36)
        </span>
        <span className="canva-stamp border-emerald-700/50 text-emerald-800 bg-emerald-50 text-[9px] py-0.5 px-1.5 rotate-[-1deg]">
          Live WebGL Simulation
        </span>
      </div>
    </div>
  );
};
