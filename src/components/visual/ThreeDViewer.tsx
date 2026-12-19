// ============================================================================
// SARVAGYA AI — THREE.JS 3D SCENE & SCIENTIFIC VIEWER
// Procedural WebGL rendering for molecules, planetary bodies & orbital systems
// Strictly adhering to Three.js architecture, resource disposal & zero-pill design
// ============================================================================

import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  RotateCcw,
  Maximize2,
  Minimize2,
  Eye,
  Sliders,
  ChevronDown,
  ChevronUp,
  Atom,
  Globe,
  Radio,
  Layers,
} from "lucide-react";
import { ThreeDViewerProps, ThreeDSceneType } from "./types.ts";

export const ThreeDViewer: React.FC<ThreeDViewerProps> = ({
  sceneType = "molecule",
  modelIdentifier = "caffeine",
  title,
  description,
  autoRotate: initialAutoRotate = true,
  height = 420,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [autoRotate, setAutoRotate] = useState(initialAutoRotate);
  const [wireframe, setWireframe] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [activePreset, setActivePreset] = useState<ThreeDSceneType>(sceneType);
  const [rotationSpeed, setRotationSpeed] = useState(1);
  const [webglError, setWebglError] = useState<string | null>(null);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const meshGroupRef = useRef<THREE.Group | null>(null);
  const materialsRef = useRef<THREE.Material[]>([]);
  const autoRotateRef = useRef(autoRotate);
  const rotationSpeedRef = useRef(rotationSpeed);
  const desiredCameraPosRef = useRef<THREE.Vector3 | null>(null);
  const desiredTargetRef = useRef<THREE.Vector3 | null>(null);

  const setCameraPreset = (preset: "reset" | "top" | "side") => {
    const camMap: Record<typeof preset, [number, number, number]> = {
      reset: [0, 2, 7],
      top: [0.01, 7.2, 0.8],
      side: [7.2, 1.1, 0],
    };
    const [x, y, z] = camMap[preset];
    desiredCameraPosRef.current = new THREE.Vector3(x, y, z);
    desiredTargetRef.current = new THREE.Vector3(0, 0, 0);
  };

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    rotationSpeedRef.current = rotationSpeed;
  }, [rotationSpeed]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    setWebglError(null);

    // Detect software GL
    const isSoftwareGl = (() => {
      try {
        const gl = document.createElement("canvas").getContext("webgl2");
        if (!gl) return true;
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension("WEBGL_lose_context")?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = container.clientWidth || 600;
    const heightPx = typeof height === "number" ? height : 420;

    // Scene setup
    const scene = new THREE.Scene();
    sceneRef.current = scene;
    scene.background = new THREE.Color(0x060810);
    scene.fog = new THREE.FogExp2(0x060810, 0.025);

    // Camera setup
    const camera = new THREE.PerspectiveCamera(45, width / heightPx, 0.1, 100);
    camera.position.set(0, 2, 7);
    cameraRef.current = camera;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: "high-performance",
        alpha: false,
      });
    } catch (err: any) {
      setWebglError(err?.message || "WebGL hardware context is unavailable in this browser.");
      return;
    }

    renderer.setSize(width, heightPx);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    container.replaceChildren();
    container.appendChild(renderer.domElement);

    // Studio Environment map via RoomEnvironment on all GL drivers for calibrated PBR reflections
    let envTarget: THREE.WebGLRenderTarget | null = null;
    try {
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
      scene.environment = envTarget.texture;
      roomEnv.dispose();
      pmremGenerator.dispose();
    } catch {
      scene.add(new THREE.AmbientLight(0xdbeafe, 0.9));
    }

    // Studio 3-point Lighting
    const keyLight = new THREE.DirectionalLight(0xfff5e6, 2.2);
    keyLight.position.set(5, 8, 6);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    scene.add(keyLight);

    const fillLight = new THREE.HemisphereLight(0x38bdf8, 0x090d16, 1.2);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0x818cf8, 1.5);
    rimLight.position.set(-6, 3, -6);
    scene.add(rimLight);

    // Ground Contact Shadow Plane
    const contactPlaneGeo = new THREE.PlaneGeometry(12, 12);
    const contactPlaneMat = new THREE.MeshBasicMaterial({
      color: 0x020307,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    });
    const contactPlane = new THREE.Mesh(contactPlaneGeo, contactPlaneMat);
    contactPlane.rotation.x = -Math.PI / 2;
    contactPlane.position.y = -2;
    scene.add(contactPlane);

    // Orbit Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controlsRef.current = controls;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.05;
    controls.maxDistance = 20;
    controls.minDistance = 2;

    const cancelCameraTween = () => {
      desiredCameraPosRef.current = null;
      desiredTargetRef.current = null;
    };
    controls.addEventListener("start", cancelCameraTween);

    // Procedural Calibration Plate CanvasTexture (SRGBColorSpace + Max Anisotropy)
    const plateCanvas = document.createElement("canvas");
    plateCanvas.width = 512;
    plateCanvas.height = 512;
    const plateCtx = plateCanvas.getContext("2d");
    if (plateCtx) {
      plateCtx.fillStyle = "#0b1120";
      plateCtx.fillRect(0, 0, 512, 512);
      plateCtx.strokeStyle = "rgba(56, 189, 248, 0.35)";
      plateCtx.lineWidth = 2;
      for (let r = 48; r <= 240; r += 48) {
        plateCtx.beginPath();
        plateCtx.arc(256, 256, r, 0, Math.PI * 2);
        plateCtx.stroke();
      }
      plateCtx.strokeStyle = "rgba(99, 102, 241, 0.3)";
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6;
        plateCtx.beginPath();
        plateCtx.moveTo(256 + Math.cos(a) * 48, 256 + Math.sin(a) * 48);
        plateCtx.lineTo(256 + Math.cos(a) * 240, 256 + Math.sin(a) * 240);
        plateCtx.stroke();
      }
    }
    const deckTexture = new THREE.CanvasTexture(plateCanvas);
    deckTexture.colorSpace = THREE.SRGBColorSpace;
    deckTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();

    // Procedural Model Group
    const modelGroup = new THREE.Group();
    meshGroupRef.current = modelGroup;
    scene.add(modelGroup);

    materialsRef.current = [];

    // Build procedural 3D model based on preset
    const buildScene = (type: ThreeDSceneType) => {
      // Clear previous children
      while (modelGroup.children.length > 0) {
        const child = modelGroup.children[0] as THREE.Mesh;
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
          else child.material.dispose();
        }
        modelGroup.remove(child);
      }
      materialsRef.current = [];

      if (type === "molecule") {
        // Molecule (Ball-and-stick model with carbon, nitrogen, oxygen, hydrogen)
        const segs = isSoftwareGl ? 16 : 32;
        const smallSegs = isSoftwareGl ? 12 : 24;
        const atomGeo = new THREE.SphereGeometry(0.35, segs, segs);
        const smallAtomGeo = new THREE.SphereGeometry(0.2, smallSegs, smallSegs);
        const bondGeo = new THREE.CylinderGeometry(0.06, 0.06, 1, isSoftwareGl ? 8 : 16);

        const carbonMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.2, metalness: 0.4 });
        const nitrogenMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.15, metalness: 0.5 });
        const oxygenMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.2, metalness: 0.3 });
        const hydrogenMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3, metalness: 0.1 });
        const bondMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.4, metalness: 0.6 });

        materialsRef.current.push(carbonMat, nitrogenMat, oxygenMat, hydrogenMat, bondMat);

        // Core Ring
        const ringAtoms = [
          { pos: [-1.2, 0, 0], mat: carbonMat },
          { pos: [-0.6, 1.0, 0], mat: nitrogenMat },
          { pos: [0.6, 1.0, 0], mat: carbonMat },
          { pos: [1.2, 0, 0], mat: nitrogenMat },
          { pos: [0.6, -1.0, 0], mat: carbonMat },
          { pos: [-0.6, -1.0, 0], mat: carbonMat },
          // Functional groups
          { pos: [-1.2, 1.9, 0.4], mat: oxygenMat },
          { pos: [1.3, -1.8, 0], mat: oxygenMat },
          { pos: [2.1, 0.6, 0.5], mat: carbonMat },
          { pos: [-2.1, -0.4, -0.3], mat: hydrogenMat },
          { pos: [2.6, 1.4, 0.8], mat: hydrogenMat },
        ];

        ringAtoms.forEach((a) => {
          const mesh = new THREE.Mesh(a.mat === hydrogenMat ? smallAtomGeo : atomGeo, a.mat);
          mesh.position.set(a.pos[0], a.pos[1], a.pos[2]);
          mesh.castShadow = !isSoftwareGl;
          modelGroup.add(mesh);
        });

        // Bonds + Valence Collars
        const collarGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.18, isSoftwareGl ? 8 : 14);
        const collarMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.25, metalness: 0.7 });
        materialsRef.current.push(collarMat);
        for (let i = 0; i < 6; i++) {
          const a1 = ringAtoms[i].pos;
          const a2 = ringAtoms[(i + 1) % 6].pos;
          const bond = new THREE.Mesh(bondGeo, bondMat);
          const collar = new THREE.Mesh(collarGeo, collarMat);
          const p1 = new THREE.Vector3(a1[0], a1[1], a1[2]);
          const p2 = new THREE.Vector3(a2[0], a2[1], a2[2]);
          const dist = p1.distanceTo(p2);
          const mid = p1.clone().add(p2).multiplyScalar(0.5);
          const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), p2.clone().sub(p1).normalize());
          bond.scale.set(1, dist, 1);
          bond.position.copy(mid);
          bond.quaternion.copy(quat);
          collar.position.copy(mid);
          collar.quaternion.copy(quat);
          modelGroup.add(bond);
          modelGroup.add(collar);
        }
        // Substituent bonds to oxygen/methyl/hydrogen branches
        const branchPairs: Array<[number, number]> = [
          [1, 6],
          [4, 7],
          [3, 8],
          [0, 9],
          [8, 10],
        ];
        for (const [ia, ib] of branchPairs) {
          const a1 = ringAtoms[ia].pos;
          const a2 = ringAtoms[ib].pos;
          const p1 = new THREE.Vector3(a1[0], a1[1], a1[2]);
          const p2 = new THREE.Vector3(a2[0], a2[1], a2[2]);
          const bond = new THREE.Mesh(bondGeo, bondMat);
          bond.scale.set(0.85, p1.distanceTo(p2), 0.85);
          bond.position.copy(p1).add(p2).multiplyScalar(0.5);
          bond.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p2.clone().sub(p1).normalize());
          modelGroup.add(bond);
        }
      } else if (type === "planet" || type === "solar_system") {
        // Composite Planetary Body keyed to modelIdentifier
        const bodyKey = String(modelIdentifier || "mars").trim().toLowerCase();
        const bodySpecs: Record<
          string,
          { body: number; band: number; atmos: number; atmosOpacity: number; ring: boolean; ringColor?: number; ringTilt?: number; moon: boolean }
        > = {
          mercury: { body: 0x64748b, band: 0x94a3b8, atmos: 0x94a3b8, atmosOpacity: 0.06, ring: false, moon: false },
          venus: { body: 0xd97706, band: 0xfde047, atmos: 0xf59e0b, atmosOpacity: 0.34, ring: false, moon: false },
          earth: { body: 0x1d4ed8, band: 0xe0f2fe, atmos: 0x38bdf8, atmosOpacity: 0.28, ring: false, moon: true },
          mars: { body: 0xd94e28, band: 0xfdba74, atmos: 0xf97316, atmosOpacity: 0.16, ring: false, moon: true },
          jupiter: { body: 0xc2783e, band: 0xfef3c7, atmos: 0xfbbf24, atmosOpacity: 0.2, ring: false, moon: true },
          saturn: { body: 0xd9b36c, band: 0xfef08a, atmos: 0xfde047, atmosOpacity: 0.2, ring: true, ringColor: 0xcbd5e1, moon: true },
          uranus: { body: 0x22d3ee, band: 0xa5f3fc, atmos: 0x67e8f9, atmosOpacity: 0.24, ring: true, ringColor: 0x94a3b8, ringTilt: Math.PI / 2, moon: true },
          neptune: { body: 0x2563eb, band: 0x93c5fd, atmos: 0x60a5fa, atmosOpacity: 0.26, ring: false, moon: true },
          pluto: { body: 0xb89f8d, band: 0xe7d8c9, atmos: 0xbae6fd, atmosOpacity: 0.1, ring: false, moon: true },
          titan: { body: 0xd97706, band: 0xfcd34d, atmos: 0xf59e0b, atmosOpacity: 0.32, ring: false, moon: false },
          europa: { body: 0xdbeafe, band: 0x93c5fd, atmos: 0x7dd3fc, atmosOpacity: 0.15, ring: false, moon: false },
        };
        const spec = bodySpecs[bodyKey] || {
          body: type === "solar_system" ? 0x0284c7 : 0x64748b,
          band: type === "solar_system" ? 0xbae6fd : 0xcbd5e1,
          atmos: type === "solar_system" ? 0x38bdf8 : 0x94a3b8,
          atmosOpacity: 0.16,
          ring: type === "solar_system",
          ringColor: 0x94a3b8,
          moon: true,
        };

        const segs = isSoftwareGl ? 24 : 48;
        const planetGeo = new THREE.SphereGeometry(1.55, segs, segs);
        const planetMat = new THREE.MeshStandardMaterial({
          color: spec.body,
          roughness: 0.68,
          metalness: 0.18,
        });
        materialsRef.current.push(planetMat);

        const planet = new THREE.Mesh(planetGeo, planetMat);
        planet.castShadow = !isSoftwareGl;
        planet.receiveShadow = !isSoftwareGl;
        modelGroup.add(planet);

        // Equatorial Cloud / Surface Feature Band Torus
        const bandGeo = new THREE.TorusGeometry(1.56, 0.06, 12, segs);
        const bandMat = new THREE.MeshStandardMaterial({
          color: spec.band,
          roughness: 0.35,
          metalness: 0.05,
        });
        materialsRef.current.push(bandMat);
        const band = new THREE.Mesh(bandGeo, bandMat);
        band.rotation.x = Math.PI / 2;
        modelGroup.add(band);

        // Atmosphere glow shell
        const atmosGeo = new THREE.SphereGeometry(1.66, segs, segs);
        const atmosMat = new THREE.MeshStandardMaterial({
          color: spec.atmos,
          transparent: true,
          opacity: spec.atmosOpacity,
          roughness: 0.1,
          depthWrite: false,
        });
        materialsRef.current.push(atmosMat);
        modelGroup.add(new THREE.Mesh(atmosGeo, atmosMat));

        // Planetary Rings (only for ringed bodies such as Saturn & Uranus)
        if (spec.ring) {
          const ringGeo = new THREE.RingGeometry(2.15, 3.35, 64);
          const ringMat = new THREE.MeshStandardMaterial({
            color: spec.ringColor ?? 0x94a3b8,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.72,
            roughness: 0.4,
            metalness: 0.25,
          });
          materialsRef.current.push(ringMat);
          const ring = new THREE.Mesh(ringGeo, ringMat);
          ring.rotation.x = Math.PI / 2.3;
          ring.rotation.y = 0.2;
          if (spec.ringTilt) ring.rotation.z = spec.ringTilt;
          modelGroup.add(ring);
        }

        // Companion Moon / Moonlet
        if (spec.moon) {
          const moonGeo = new THREE.SphereGeometry(bodyKey === "pluto" ? 0.38 : 0.24, 16, 16);
          const moonMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.8, metalness: 0.1 });
          materialsRef.current.push(moonMat);
          const moon = new THREE.Mesh(moonGeo, moonMat);
          moon.position.set(2.85, 0.35, 0.9);
          modelGroup.add(moon);
        }
      } else if (type === "satellite_orbit") {
        // Earth with articulated spacecraft satellite (Gold Foil Bus + High-Gain Dish + Solar Wings)
        const segs = isSoftwareGl ? 24 : 40;
        const earthGeo = new THREE.SphereGeometry(1.4, segs, segs);
        const earthMat = new THREE.MeshStandardMaterial({
          color: 0x1e3a8a,
          roughness: 0.45,
          metalness: 0.25,
        });
        materialsRef.current.push(earthMat);
        modelGroup.add(new THREE.Mesh(earthGeo, earthMat));

        const orbitCurve = new THREE.EllipseCurve(0, 0, 3.2, 2.6, 0, 2 * Math.PI, false, 0);
        const points = orbitCurve.getPoints(100);
        const orbitGeo = new THREE.BufferGeometry().setFromPoints(
          points.map((p) => new THREE.Vector3(p.x, 0, p.y))
        );
        const orbitMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65 });
        const orbitLine = new THREE.Line(orbitGeo, orbitMat);
        orbitLine.rotation.x = Math.PI / 4;
        modelGroup.add(orbitLine);

        const satGroup = new THREE.Group();
        const bodyGeo = new THREE.BoxGeometry(0.36, 0.36, 0.48);
        const bodyMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.92, roughness: 0.24 });
        const panelGeo = new THREE.BoxGeometry(1.65, 0.03, 0.38);
        const panelMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, metalness: 0.8, roughness: 0.14 });
        const dishGeo = new THREE.ConeGeometry(0.16, 0.12, 16, 1, true);
        const dishMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.7, roughness: 0.3, side: THREE.DoubleSide });
        materialsRef.current.push(bodyMat, panelMat, dishMat);

        satGroup.add(new THREE.Mesh(bodyGeo, bodyMat));
        satGroup.add(new THREE.Mesh(panelGeo, panelMat));
        const dish = new THREE.Mesh(dishGeo, dishMat);
        dish.rotation.x = Math.PI / 2;
        dish.position.set(0, 0, 0.3);
        satGroup.add(dish);
        satGroup.position.set(2.8, 1.2, 0);
        modelGroup.add(satGroup);
      } else {
        // Composite 7-Part Kinetic Sculpture (Pedestal + Extruded Octagonal Core + Etched Plate + Torus Knot + Gimbal Rings + Beacon Nodes)
        const basePoints = [
          new THREE.Vector2(0, -1.75),
          new THREE.Vector2(1.45, -1.75),
          new THREE.Vector2(1.35, -1.55),
          new THREE.Vector2(1.0, -1.45),
          new THREE.Vector2(0.85, -1.2),
          new THREE.Vector2(0, -1.2),
        ];
        const pedestalGeo = new THREE.LatheGeometry(basePoints, 32);
        const pedestalMat = new THREE.MeshStandardMaterial({
          color: 0x1e293b,
          metalness: 0.85,
          roughness: 0.25,
        });
        materialsRef.current.push(pedestalMat);
        const pedestal = new THREE.Mesh(pedestalGeo, pedestalMat);
        pedestal.castShadow = !isSoftwareGl;
        pedestal.receiveShadow = !isSoftwareGl;
        modelGroup.add(pedestal);

        // Etched Calibration Disc seated just above pedestal (polygonOffset prevents Z-fighting)
        const deckGeo = new THREE.CircleGeometry(1.42, 48);
        const deckMat = new THREE.MeshStandardMaterial({
          map: deckTexture,
          roughness: 0.65,
          metalness: 0.15,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        materialsRef.current.push(deckMat);
        const deckMesh = new THREE.Mesh(deckGeo, deckMat);
        deckMesh.rotation.x = -Math.PI / 2;
        deckMesh.position.y = -1.53;
        modelGroup.add(deckMesh);

        // Beveled ExtrudeGeometry Octagonal Core Housing
        const octShape = new THREE.Shape();
        for (let i = 0; i < 8; i++) {
          const angle = (i / 8) * Math.PI * 2;
          const x = Math.cos(angle) * 0.72;
          const y = Math.sin(angle) * 0.72;
          if (i === 0) octShape.moveTo(x, y);
          else octShape.lineTo(x, y);
        }
        octShape.closePath();
        const housingGeo = new THREE.ExtrudeGeometry(octShape, {
          depth: 0.22,
          bevelEnabled: true,
          bevelThickness: 0.04,
          bevelSize: 0.04,
          bevelSegments: 2,
        });
        housingGeo.center();
        const housingMat = new THREE.MeshStandardMaterial({
          color: 0x334155,
          roughness: 0.62,
          metalness: 0.25,
        });
        materialsRef.current.push(housingMat);
        const housing = new THREE.Mesh(housingGeo, housingMat);
        housing.rotation.x = Math.PI / 2;
        housing.position.y = -1.06;
        modelGroup.add(housing);

        // Primary Torus Knot Core
        const knotGeo = new THREE.TorusKnotGeometry(0.92, 0.24, isSoftwareGl ? 48 : 112, isSoftwareGl ? 16 : 28);
        const knotMat = isSoftwareGl
          ? new THREE.MeshStandardMaterial({
              color: 0x6366f1,
              metalness: 0.88,
              roughness: 0.16,
            })
          : new THREE.MeshPhysicalMaterial({
              color: 0x6366f1,
              metalness: 0.88,
              roughness: 0.16,
              clearcoat: 1.0,
              clearcoatRoughness: 0.08,
            });
        materialsRef.current.push(knotMat);
        const knot = new THREE.Mesh(knotGeo, knotMat);
        knot.position.y = 0.28;
        knot.castShadow = !isSoftwareGl;
        modelGroup.add(knot);

        // Dual Gimbal Stabilizer Rings
        const outerGimbalGeo = new THREE.TorusGeometry(1.52, 0.045, 12, 64);
        const innerGimbalGeo = new THREE.TorusGeometry(1.34, 0.035, 12, 64);
        const outerGimbalMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.92, roughness: 0.18 });
        const innerGimbalMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.9, roughness: 0.22 });
        materialsRef.current.push(outerGimbalMat, innerGimbalMat);

        const outerGimbal = new THREE.Mesh(outerGimbalGeo, outerGimbalMat);
        outerGimbal.position.y = 0.28;
        outerGimbal.rotation.x = Math.PI / 3;
        modelGroup.add(outerGimbal);

        const innerGimbal = new THREE.Mesh(innerGimbalGeo, innerGimbalMat);
        innerGimbal.position.y = 0.28;
        innerGimbal.rotation.y = Math.PI / 4;
        innerGimbal.rotation.x = -Math.PI / 5;
        modelGroup.add(innerGimbal);

        // 4 Radial Sensor Nodes
        const nodeGeo = new THREE.OctahedronGeometry(0.11, 0);
        const nodeMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x0891b2, emissiveIntensity: 0.45, roughness: 0.2, metalness: 0.6 });
        materialsRef.current.push(nodeMat);
        for (let k = 0; k < 4; k++) {
          const theta = (k * Math.PI) / 2;
          const node = new THREE.Mesh(nodeGeo, nodeMat);
          node.position.set(Math.cos(theta) * 1.52, 0.28, Math.sin(theta) * 1.52);
          modelGroup.add(node);
        }
      }
    };

    buildScene(activePreset);

    // Pre-allocated math helpers outside render loop
    let animationFrameId = 0;
    let swTimerId: ReturnType<typeof setTimeout> | null = null;
    let activeGlSync: WebGLSync | null = null;
    let disposed = false;
    let lastTimeMs = performance.now();

    const afterDraw = (cb: () => void) => {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== "function") {
        swTimerId = setTimeout(() => {
          if (!disposed) cb();
        }, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      activeGlSync = sync;
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) {
            try {
              gl.deleteSync(sync);
            } catch {}
          }
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          swTimerId = setTimeout(poll, 5);
        } else {
          if (sync) {
            try {
              gl.deleteSync(sync);
            } catch {}
          }
          if (activeGlSync === sync) activeGlSync = null;
          swTimerId = setTimeout(() => {
            if (!disposed) cb();
          }, 80);
        }
      };
      swTimerId = setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const nowMs = performance.now();
      const delta = Math.min((nowMs - lastTimeMs) / 1000, 0.05);
      lastTimeMs = nowMs;

      if (autoRotateRef.current && modelGroup) {
        modelGroup.rotation.y += 0.4 * delta * rotationSpeedRef.current;
        modelGroup.rotation.x += 0.15 * delta * rotationSpeedRef.current;
      }

      if (desiredCameraPosRef.current && desiredTargetRef.current) {
        const alpha = 1 - Math.exp(-8 * delta);
        camera.position.lerp(desiredCameraPosRef.current, alpha);
        controls.target.lerp(desiredTargetRef.current, alpha);
        if (camera.position.distanceTo(desiredCameraPosRef.current) < 0.03) {
          camera.position.copy(desiredCameraPosRef.current);
          controls.target.copy(desiredTargetRef.current);
          desiredCameraPosRef.current = null;
          desiredTargetRef.current = null;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        animationFrameId = requestAnimationFrame(tick);
      }
    };

    tick();

    // Resize handler
    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 600;
      const h = typeof height === "number" ? height : 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    window.addEventListener("resize", handleResize);

    return () => {
      disposed = true;
      window.removeEventListener("resize", handleResize);
      controls.removeEventListener("start", cancelCameraTween);
      cancelAnimationFrame(animationFrameId);
      if (swTimerId) clearTimeout(swTimerId);
      if (activeGlSync) {
        try {
          const gl = renderer.getContext() as WebGL2RenderingContext;
          gl?.deleteSync?.(activeGlSync);
        } catch {}
        activeGlSync = null;
      }
      scene.traverse((obj: any) => {
        if (obj.geometry && typeof obj.geometry.dispose === "function") {
          obj.geometry.dispose();
        }
        if (obj.material) {
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m: any) => m?.dispose?.());
          } else if (typeof obj.material.dispose === "function") {
            obj.material.dispose();
          }
        }
      });
      deckTexture.dispose();
      envTarget?.dispose();
      contactPlaneGeo.dispose();
      contactPlaneMat.dispose();
      controls.dispose();
      renderer.dispose();
      if (container && renderer.domElement && renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [activePreset, height, modelIdentifier]);

  // Wireframe toggle
  useEffect(() => {
    materialsRef.current.forEach((m) => {
      // @ts-ignore
      m.wireframe = wireframe;
      m.needsUpdate = true;
    });
  }, [wireframe]);

  return (
    <div
      data-testid="threed-viewer"
      className={`relative w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-[#060810] overflow-hidden ${
        isFullscreen ? "fixed inset-0 z-50 h-screen" : ""
      }`}
    >
      {/* Header Info */}
      <div className="absolute top-3 left-4 z-10 flex items-center space-x-3 pointer-events-none">
        <div className="flex h-8 w-8 items-center justify-center bg-cyan-950/60 border border-cyan-500/40 text-cyan-400">
          <Atom className="h-4 w-4" />
        </div>
        <div>
          <div className="text-xs font-mono font-bold uppercase tracking-wider text-slate-200">
            {title || `3D Spatial Engine: ${activePreset.toUpperCase()}`}
          </div>
          <div className="text-[10px] font-mono text-slate-400">
            {description || `Interactive WebGL Model • Procedural Mesh (${modelIdentifier})`}
          </div>
        </div>
      </div>

      {/* Top-Right Camera & Fullscreen Action Badges */}
      <div className="absolute top-3 right-4 z-10 flex items-center space-x-1.5 font-mono text-[10px]">
        <button
          type="button"
          onClick={() => setCameraPreset("reset")}
          className="px-2 h-7 bg-slate-900/90 border border-slate-700 text-slate-300 hover:text-cyan-300 hover:border-cyan-500/60"
          title="Reset Camera View"
        >
          Reset
        </button>
        <button
          type="button"
          onClick={() => setCameraPreset("top")}
          className="px-2 h-7 bg-slate-900/90 border border-slate-700 text-slate-300 hover:text-cyan-300 hover:border-cyan-500/60"
          title="Top Overhead View"
        >
          Top
        </button>
        <button
          type="button"
          onClick={() => setCameraPreset("side")}
          className="px-2 h-7 bg-slate-900/90 border border-slate-700 text-slate-300 hover:text-cyan-300 hover:border-cyan-500/60"
          title="Side Elevation View"
        >
          Side
        </button>
        <button
          type="button"
          onClick={() => setIsFullscreen(!isFullscreen)}
          aria-label={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}
          className="flex h-7 w-7 items-center justify-center bg-slate-900/90 border border-slate-700 text-slate-400 hover:text-white"
          title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
        >
          {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
        </button>
      </div>

      {/* 3D WebGL Canvas Container or Fallback */}
      {webglError ? (
        <div
          className="w-full flex flex-col items-center justify-center p-6 text-center bg-slate-950 border-y border-slate-800"
          style={{ height: isFullscreen ? "100vh" : height }}
        >
          <Globe className="w-8 h-8 text-amber-400 mb-2" />
          <div className="text-xs font-mono font-bold text-amber-300">WebGL 3D Viewport Unavailable</div>
          <p className="text-[11px] font-mono text-slate-400 max-w-md mt-1">{webglError}</p>
        </div>
      ) : (
        <div
          ref={mountRef}
          className="w-full cursor-grab active:cursor-grabbing"
          style={{ height: isFullscreen ? "100vh" : height }}
        />
      )}

      {/* Collapsible Bottom Control Dock (Zero viewport occlusion when inline) */}
      <div
        className={
          isFullscreen
            ? "absolute bottom-3 left-1/2 -translate-x-1/2 z-20 w-[95%] max-w-xl"
            : "relative z-20 w-full border-t border-slate-800 bg-slate-950/95"
        }
      >
        <div className={isFullscreen ? "border border-slate-800 bg-slate-950/90 shadow-2xl" : ""}>
          {/* Header toggle */}
          <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-800/80 text-[11px] font-mono text-slate-400">
            <span className="flex items-center space-x-2">
              <Sliders className="h-3 w-3 text-cyan-400" />
              <span>SPATIAL INSPECTION CONTROLS</span>
            </span>
            <button
              onClick={() => setShowControls(!showControls)}
              className="flex items-center space-x-1 text-slate-400 hover:text-slate-200"
            >
              <span>{showControls ? "Hide" : "Show"}</span>
              {showControls ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            </button>
          </div>

          {showControls && (
            <div className="p-3 space-y-2.5">
              {/* Preset Selector */}
              <div className="flex items-center space-x-1 overflow-x-auto text-xs font-mono">
                <span className="text-[10px] text-slate-500 uppercase mr-2">Scene:</span>
                {(
                  [
                    { id: "molecule", label: "Molecule" },
                    { id: "planet", label: "Planet" },
                    { id: "satellite_orbit", label: "Orbital Track" },
                    { id: "mesh", label: "Torus Knot" },
                  ] as const
                ).map((preset) => (
                  <button
                    key={preset.id}
                    onClick={() => setActivePreset(preset.id)}
                    className={`px-2.5 py-1 border transition-colors ${
                      activePreset === preset.id
                        ? "border-cyan-500 bg-cyan-950/40 text-cyan-300 font-bold"
                        : "border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {/* Toggles and Sliders */}
              <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-800/60 text-[11px] font-mono">
                {/* Auto Rotate Toggle */}
                <button
                  onClick={() => setAutoRotate(!autoRotate)}
                  className={`flex items-center justify-center space-x-1.5 py-1.5 border ${
                    autoRotate
                      ? "border-cyan-500/50 bg-cyan-950/30 text-cyan-300"
                      : "border-slate-800 bg-slate-900 text-slate-400"
                  }`}
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Rotate: {autoRotate ? "ON" : "OFF"}</span>
                </button>

                {/* Wireframe Toggle */}
                <button
                  onClick={() => setWireframe(!wireframe)}
                  className={`flex items-center justify-center space-x-1.5 py-1.5 border ${
                    wireframe
                      ? "border-purple-500/50 bg-purple-950/30 text-purple-300"
                      : "border-slate-800 bg-slate-900 text-slate-400"
                  }`}
                >
                  <Layers className="h-3 w-3" />
                  <span>Wireframe: {wireframe ? "ON" : "OFF"}</span>
                </button>

                {/* Speed Multiplier */}
                <div className="flex items-center justify-between px-2 py-1 border border-slate-800 bg-slate-900 text-slate-400">
                  <span className="text-[10px] text-slate-500">SPEED:</span>
                  <div className="flex space-x-1 text-xs">
                    {[0.5, 1, 2].map((s) => (
                      <button
                        key={s}
                        onClick={() => setRotationSpeed(s)}
                        className={`px-1 ${
                          rotationSpeed === s ? "text-cyan-400 font-bold" : "text-slate-500 hover:text-slate-300"
                        }`}
                      >
                        {s}x
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
