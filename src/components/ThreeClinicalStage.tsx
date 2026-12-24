import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, Pause, Play, RotateCcw } from 'lucide-react';
import { MODEL_3D_CATALOG } from '../data/syntheticData';
import { Model3DId } from '../types/clinical';

interface ThreeClinicalStageProps {
  modelId: Model3DId;
  selectedPartId: string;
  onSelectModel: (id: Model3DId) => void;
  onSelectPart: (partId: string) => void;
  syncNote?: string;
  darkMode: boolean;
  compact?: boolean;
  onExpandFull?: () => void;
}

// Pre-allocated math helpers outside render loop
const _tmpVec = new THREE.Vector3();
const _targetCamPos = new THREE.Vector3(0, 0.8, 5.2);
const _targetLook = new THREE.Vector3(0, 0, 0);

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.32)');
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.12)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function tagPart(obj: THREE.Object3D, partId: string, baseOffset: THREE.Vector3) {
  obj.userData.partId = partId;
  obj.userData.homePos = obj.position.clone();
  obj.userData.explodeOffset = baseOffset.clone();
  obj.traverse((child) => {
    child.userData.partId = partId;
  });
}

function buildHeartModel(): { group: THREE.Group; parts: THREE.Object3D[] } {
  const group = new THREE.Group();
  const parts: THREE.Object3D[] = [];

  const myocardiumMat = (color: number, roughness = 0.58) =>
    new THREE.MeshPhysicalMaterial({
      color,
      roughness,
      metalness: 0.04,
      clearcoat: 0.25,
      clearcoatRoughness: 0.45,
    });

  // Left Ventricle (tapered apex via LatheGeometry)
  const lvProfile = [
    new THREE.Vector2(0.01, -1.05),
    new THREE.Vector2(0.32, -0.82),
    new THREE.Vector2(0.56, -0.3),
    new THREE.Vector2(0.62, 0.28),
    new THREE.Vector2(0.46, 0.65),
    new THREE.Vector2(0.01, 0.72),
  ];
  const lvGeo = new THREE.LatheGeometry(lvProfile, 32);
  const lv = new THREE.Mesh(lvGeo, myocardiumMat(0xb91c1c, 0.52));
  lv.position.set(0.28, -0.1, 0.05);
  lv.rotation.z = 0.22;
  lv.castShadow = true;
  tagPart(lv, 'left_ventricle', new THREE.Vector3(0.7, -0.25, 0.25));
  group.add(lv);
  parts.push(lv);

  // Right Ventricle
  const rv = new THREE.Mesh(
    new THREE.SphereGeometry(0.56, 28, 22),
    myocardiumMat(0x2563eb, 0.62)
  );
  rv.scale.set(0.85, 1.3, 0.78);
  rv.position.set(-0.34, -0.12, 0.12);
  rv.rotation.z = -0.22;
  rv.castShadow = true;
  tagPart(rv, 'right_ventricle', new THREE.Vector3(-0.75, -0.25, 0.2));
  group.add(rv);
  parts.push(rv);

  // Left Atrium
  const la = new THREE.Mesh(
    new THREE.SphereGeometry(0.38, 24, 18),
    myocardiumMat(0xdc2626, 0.45)
  );
  la.scale.set(1.05, 0.9, 0.9);
  la.position.set(0.44, 0.66, -0.14);
  la.castShadow = true;
  tagPart(la, 'left_atrium', new THREE.Vector3(0.7, 0.55, -0.25));
  group.add(la);
  parts.push(la);

  // Right Atrium
  const ra = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 24, 18),
    myocardiumMat(0x1d4ed8, 0.5)
  );
  ra.scale.set(0.95, 1.0, 0.9);
  ra.position.set(-0.56, 0.56, -0.04);
  ra.castShadow = true;
  tagPart(ra, 'right_atrium', new THREE.Vector3(-0.75, 0.55, -0.15));
  group.add(ra);
  parts.push(ra);

  // Aortic Arch & Branches
  const aortaGroup = new THREE.Group();
  const aortaCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.12, 0.45, 0.08),
    new THREE.Vector3(0.08, 1.05, 0.12),
    new THREE.Vector3(0.28, 1.42, -0.06),
    new THREE.Vector3(0.42, 1.15, -0.45),
    new THREE.Vector3(0.28, -0.35, -0.58),
  ]);
  const aortaMesh = new THREE.Mesh(
    new THREE.TubeGeometry(aortaCurve, 40, 0.16, 16, false),
    myocardiumMat(0xe11d48, 0.36)
  );
  aortaMesh.castShadow = true;
  aortaGroup.add(aortaMesh);
  // Three arch branch stubs
  [-0.08, 0.08, 0.24].forEach((bx, idx) => {
    const stub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.048, 0.36, 12),
      myocardiumMat(0xe11d48, 0.36)
    );
    stub.position.set(0.1 + bx, 1.56 - idx * 0.03, 0.04 - idx * 0.08);
    stub.rotation.z = -0.1 + idx * 0.08;
    aortaGroup.add(stub);
  });
  tagPart(aortaGroup, 'aorta', new THREE.Vector3(0, 0.85, -0.25));
  group.add(aortaGroup);
  parts.push(aortaGroup);

  // Epicardial Coronary Artery Tree (LAD + Circumflex wrapping ventricles)
  const coronaryGroup = new THREE.Group();
  const coronaryMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.28,
    metalness: 0.18,
  });
  const ladCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.06, 0.56, 0.44),
    new THREE.Vector3(0.0, 0.16, 0.62),
    new THREE.Vector3(0.08, -0.28, 0.58),
    new THREE.Vector3(0.24, -0.74, 0.4),
  ]);
  const cxCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.06, 0.56, 0.44),
    new THREE.Vector3(0.45, 0.44, 0.52),
    new THREE.Vector3(0.76, 0.16, 0.34),
    new THREE.Vector3(0.74, -0.24, 0.14),
  ]);
  coronaryGroup.add(new THREE.Mesh(new THREE.TubeGeometry(ladCurve, 28, 0.034, 10, false), coronaryMat));
  coronaryGroup.add(new THREE.Mesh(new THREE.TubeGeometry(cxCurve, 24, 0.028, 10, false), coronaryMat));
  tagPart(coronaryGroup, 'coronary_artery', new THREE.Vector3(0.1, 0, 0.85));
  group.add(coronaryGroup);
  parts.push(coronaryGroup);

  return { group, parts };
}

function buildMoleculeModel(): { group: THREE.Group; parts: THREE.Object3D[] } {
  const group = new THREE.Group();
  const parts: THREE.Object3D[] = [];

  // 7 Transmembrane Alpha-Helices
  const helicesGroup = new THREE.Group();
  const helixMat = new THREE.MeshPhysicalMaterial({
    color: 0x0284c7,
    roughness: 0.35,
    metalness: 0.22,
    clearcoat: 0.3,
  });
  const count = 7;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const radius = 0.92 + (i % 2) * 0.12;
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s <= 28; s++) {
      const t = s / 28;
      const y = (t - 0.5) * 2.2;
      const spiral = t * Math.PI * 5;
      pts.push(
        new THREE.Vector3(
          Math.cos(angle) * radius + Math.cos(spiral) * 0.13,
          y,
          Math.sin(angle) * radius + Math.sin(spiral) * 0.13
        )
      );
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 52, 0.085, 10, false), helixMat.clone());
    tube.castShadow = true;
    helicesGroup.add(tube);
  }
  tagPart(helicesGroup, 'receptor_helices', new THREE.Vector3(0, 0, 0));
  group.add(helicesGroup);
  parts.push(helicesGroup);

  // Orthosteric Binding Pocket Ring
  const pocketGroup = new THREE.Group();
  const pocketMat = new THREE.MeshStandardMaterial({
    color: 0x0f766e,
    roughness: 0.4,
    metalness: 0.35,
    transparent: true,
    opacity: 0.88,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.09, 18, 48), pocketMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.28;
  pocketGroup.add(ring);
  tagPart(pocketGroup, 'binding_pocket', new THREE.Vector3(0, 0.65, 0.45));
  group.add(pocketGroup);
  parts.push(pocketGroup);

  // Central Small-Molecule Ligand Pharmacophore
  const ligandGroup = new THREE.Group();
  const atomMatPrimary = new THREE.MeshPhysicalMaterial({
    color: 0xf59e0b,
    roughness: 0.22,
    metalness: 0.35,
    clearcoat: 0.6,
  });
  const atomMatAccent = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    roughness: 0.3,
    metalness: 0.15,
  });
  const bondMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.32,
    metalness: 0.72,
  });
  const nodes: Array<[number, number, number, number, boolean]> = [
    [0, 0.28, 0, 0.19, true],
    [0.34, 0.48, 0.16, 0.13, false],
    [-0.36, 0.42, -0.14, 0.14, false],
    [0.14, 0.12, -0.34, 0.12, true],
    [-0.18, 0.08, 0.32, 0.13, true],
    [0.02, 0.74, 0.0, 0.11, false],
  ];
  nodes.forEach(([x, y, z, r, primary], idx) => {
    const atom = new THREE.Mesh(
      new THREE.SphereGeometry(r, 20, 16),
      primary ? atomMatPrimary : atomMatAccent
    );
    atom.position.set(x, y, z);
    atom.castShadow = true;
    ligandGroup.add(atom);
    if (idx > 0) {
      const start = new THREE.Vector3(0, 0.28, 0);
      const end = new THREE.Vector3(x, y, z);
      const bondLen = start.distanceTo(end);
      const bond = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, bondLen, 10), bondMat);
      bond.position.copy(start).lerp(end, 0.5);
      bond.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        end.clone().sub(start).normalize()
      );
      ligandGroup.add(bond);
    }
  });
  tagPart(ligandGroup, 'ligand_core', new THREE.Vector3(0, 1.05, 0.25));
  group.add(ligandGroup);
  parts.push(ligandGroup);

  // Intracellular Effector Signaling Domain
  const effector = new THREE.Mesh(
    new THREE.TorusKnotGeometry(0.36, 0.095, 64, 12, 2, 3),
    new THREE.MeshStandardMaterial({ color: 0x6366f1, roughness: 0.44, metalness: 0.28 })
  );
  effector.position.set(0, -1.35, 0);
  effector.castShadow = true;
  tagPart(effector, 'effector_domain', new THREE.Vector3(0, -0.85, 0));
  group.add(effector);
  parts.push(effector);

  return { group, parts };
}

function buildLungsModel(): { group: THREE.Group; parts: THREE.Object3D[] } {
  const group = new THREE.Group();
  const parts: THREE.Object3D[] = [];

  // Trachea with cartilage rings
  const tracheaGroup = new THREE.Group();
  const tracheaMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.52, metalness: 0.1 });
  const ringMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.38, metalness: 0.2 });
  const tracheaTube = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 1.25, 20), tracheaMat);
  tracheaTube.position.set(0, 1.08, 0);
  tracheaGroup.add(tracheaTube);
  for (let i = 0; i < 6; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.025, 8, 24), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 0.62 + i * 0.18, 0);
    tracheaGroup.add(ring);
  }
  tagPart(tracheaGroup, 'trachea', new THREE.Vector3(0, 0.85, 0));
  group.add(tracheaGroup);
  parts.push(tracheaGroup);

  // Bronchial Tree
  const bronchiGroup = new THREE.Group();
  const bronchusMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.42, metalness: 0.12 });
  const branches = [
    [new THREE.Vector3(0, 0.48, 0), new THREE.Vector3(-0.56, 0.12, 0.05), new THREE.Vector3(-0.92, -0.35, 0.08)],
    [new THREE.Vector3(0, 0.48, 0), new THREE.Vector3(0.54, 0.14, 0.04), new THREE.Vector3(0.88, -0.32, 0.06)],
    [new THREE.Vector3(-0.56, 0.12, 0.05), new THREE.Vector3(-0.78, 0.32, -0.05), new THREE.Vector3(-1.05, 0.36, -0.06)],
    [new THREE.Vector3(0.54, 0.14, 0.04), new THREE.Vector3(0.76, 0.35, -0.04), new THREE.Vector3(1.02, 0.38, -0.05)],
  ];
  branches.forEach((pts, idx) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    const radius = idx < 2 ? 0.09 : 0.055;
    bronchiGroup.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 18, radius, 10, false), bronchusMat));
  });
  tagPart(bronchiGroup, 'bronchi', new THREE.Vector3(0, 0.1, 0.55));
  group.add(bronchiGroup);
  parts.push(bronchiGroup);

  // Lung Parenchyma Shells (semi-translucent so bronchi/alveoli show inside!)
  const makeLung = (side: -1 | 1, color: number) => {
    const g = new THREE.Group();
    const mat = new THREE.MeshPhysicalMaterial({
      color,
      roughness: 0.65,
      metalness: 0.02,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    const upper = new THREE.Mesh(new THREE.SphereGeometry(0.68, 28, 22), mat);
    upper.scale.set(0.82, 1.38, 0.78);
    upper.position.set(side * 0.88, 0.02, 0);
    upper.rotation.z = side * -0.14;
    upper.renderOrder = 2;
    g.add(upper);

    const lower = new THREE.Mesh(new THREE.SphereGeometry(0.58, 24, 18), mat);
    lower.scale.set(0.95, 0.88, 0.76);
    lower.position.set(side * 0.96, -0.58, -0.04);
    lower.renderOrder = 2;
    g.add(lower);
    return g;
  };

  const rightLung = makeLung(-1, 0xf43f5e);
  tagPart(rightLung, 'right_lung', new THREE.Vector3(-0.9, 0, -0.15));
  group.add(rightLung);
  parts.push(rightLung);

  const leftLung = makeLung(1, 0xfb7185);
  tagPart(leftLung, 'left_lung', new THREE.Vector3(0.9, 0, -0.15));
  group.add(leftLung);
  parts.push(leftLung);

  // Instanced Alveolar Clusters
  const alveoliGeo = new THREE.SphereGeometry(0.065, 10, 8);
  const alveoliMat = new THREE.MeshStandardMaterial({ color: 0x14b8a6, roughness: 0.32, metalness: 0.1 });
  const alveoliCount = 36;
  const inst = new THREE.InstancedMesh(alveoliGeo, alveoliMat, alveoliCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < alveoliCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const angle = (i * 2.399) % (Math.PI * 2);
    const r = 0.12 + (i % 5) * 0.055;
    dummy.position.set(
      side * 0.9 + Math.cos(angle) * r,
      -0.38 + Math.sin(i * 1.1) * 0.25,
      Math.sin(angle) * r * 0.8
    );
    const s = 0.85 + (i % 4) * 0.1;
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.computeBoundingSphere();
  tagPart(inst, 'alveoli', new THREE.Vector3(0, -0.55, 0.7));
  group.add(inst);
  parts.push(inst);

  return { group, parts };
}

export function ThreeClinicalStage({
  modelId,
  selectedPartId,
  onSelectModel,
  onSelectPart,
  syncNote,
  darkMode,
  compact = false,
  onExpandFull,
}: ThreeClinicalStageProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [explode, setExplode] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [dockOpen, setDockOpen] = useState(!compact);

  const modelIdRef = useRef(modelId);
  const selectedPartRef = useRef(selectedPartId);
  const explodeRef = useRef(explode);
  const playingRef = useRef(playing);
  const darkModeRef = useRef(darkMode);
  const onSelectPartRef = useRef(onSelectPart);
  const resetCameraRef = useRef<(() => void) | null>(null);

  modelIdRef.current = modelId;
  selectedPartRef.current = selectedPartId;
  explodeRef.current = explode;
  playingRef.current = playing;
  darkModeRef.current = darkMode;
  onSelectPartRef.current = onSelectPart;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === 'h' || e.key === 'H') && !compact) {
        const tag = (document.activeElement?.tagName || '').toLowerCase();
        if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
          setDockOpen((prev) => !prev);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [compact]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = Math.max(240, mount.clientWidth);
    const height = Math.max(200, mount.clientHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(width, height);
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const bgHex = darkModeRef.current ? 0x0b0f17 : 0xf1f5f9;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 8, 18);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 40);
    camera.position.set(0, 0.8, 5.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2.6;
    controls.maxDistance = 10;

    // 3-point warm/cool studio rig
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.85);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff7ed, 2.2);
    key.position.set(3.8, 5.2, 4.2);
    key.castShadow = !isSoftwareGl;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x99f6e4, 1.15);
    rim.position.set(-4.2, 2.5, -3.5);
    scene.add(rim);

    // Contact shadow grounding plane
    const shadowTex = createContactShadowTexture();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 4.4),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.55 })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -1.78;
    scene.add(shadowPlane);

    const models: Record<Model3DId, { group: THREE.Group; parts: THREE.Object3D[] }> = {
      heart: buildHeartModel(),
      molecule: buildMoleculeModel(),
      lungs: buildLungsModel(),
    };
    (Object.keys(models) as Model3DId[]).forEach((k) => {
      models[k].group.visible = k === modelIdRef.current;
      scene.add(models[k].group);
    });

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Raycasting selection
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const activeGroup = models[modelIdRef.current].group;
      const hits = raycaster.intersectObjects(activeGroup.children, true);
      const hitPart = hits.find((h) => h.object.userData.partId)?.object.userData.partId;
      if (hitPart) onSelectPartRef.current(String(hitPart));
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    let camTransitionActive = false;
    controls.addEventListener('start', () => {
      camTransitionActive = false;
    });
    resetCameraRef.current = () => {
      _targetCamPos.set(0, 0.8, 5.2);
      _targetLook.set(0, 0, 0);
      camTransitionActive = true;
    };

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;

      // Sync theme background smoothly
      const desiredBg = darkModeRef.current ? 0x0b0f17 : 0xf1f5f9;
      if ((scene.background as THREE.Color).getHex() !== desiredBg) {
        (scene.background as THREE.Color).setHex(desiredBg);
        if (scene.fog instanceof THREE.Fog) scene.fog.color.setHex(desiredBg);
      }

      // Show only active model & update exploded offsets + selection highlight
      (Object.keys(models) as Model3DId[]).forEach((k) => {
        const active = k === modelIdRef.current;
        models[k].group.visible = active;
        if (!active) return;

        if (playingRef.current) {
          models[k].group.rotation.y += dt * 0.22;
          if (k === 'heart') {
            const beat = 1 + Math.pow(Math.max(0, Math.sin(t * 4.4)), 6) * 0.055;
            models[k].group.scale.setScalar(beat);
          } else if (k === 'lungs') {
            const breath = 1 + Math.sin(t * 1.45) * 0.04;
            models[k].group.scale.set(breath, 1 + Math.sin(t * 1.45) * 0.025, breath);
          } else {
            models[k].group.scale.setScalar(1);
          }
        }

        models[k].parts.forEach((p) => {
          const home = p.userData.homePos as THREE.Vector3;
          const off = p.userData.explodeOffset as THREE.Vector3;
          _tmpVec.copy(home).addScaledVector(off, explodeRef.current);
          p.position.x = THREE.MathUtils.damp(p.position.x, _tmpVec.x, 7, dt);
          p.position.y = THREE.MathUtils.damp(p.position.y, _tmpVec.y, 7, dt);
          p.position.z = THREE.MathUtils.damp(p.position.z, _tmpVec.z, 7, dt);

          const isSelected = p.userData.partId === selectedPartRef.current;
          p.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              const mat = (child as THREE.Mesh).material;
              if (mat && 'emissive' in mat) {
                const m = mat as THREE.MeshStandardMaterial;
                m.emissive.setHex(isSelected ? 0x0f766e : 0x000000);
                m.emissiveIntensity = isSelected ? 0.36 : 0;
              }
            }
          });
        });
      });

      if (camTransitionActive) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetCamPos.x, 6, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetCamPos.y, 6, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetCamPos.z, 6, dt);
        controls.target.lerp(_targetLook, 1 - Math.exp(-6 * dt));
        if (camera.position.distanceTo(_targetCamPos) < 0.02) camTransitionActive = false;
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    const ro = new ResizeObserver(() => {
      if (!mount || disposed) return;
      const w = Math.max(200, mount.clientWidth);
      const h = Math.max(180, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(mount);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      shadowTex.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry.dispose();
          if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
          else mesh.material.dispose();
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, []);

  const meta = MODEL_3D_CATALOG[modelId];
  const activePart = meta.parts.find((p) => p.id === selectedPartId) || meta.parts[0];

  return (
    <div
      className={`relative flex flex-col w-full ${
        compact ? 'h-[340px]' : 'h-[calc(100vh-118px)] min-h-[540px]'
      } bg-slate-100 dark:bg-[#0B0F17] overflow-hidden border border-slate-200 dark:border-slate-800 rounded-lg`}
    >
      {/* Isolated WebGL canvas container (no backdrop-blur over WebGL!) */}
      <div ref={mountRef} className="w-full h-full flex-1 cursor-grab active:cursor-grabbing" />

      {/* Minimal Top-Left Title / Disclaimer Badge */}
      <div className="absolute top-3 left-3 max-w-[78%] pointer-events-none">
        <div className="bg-white/95 dark:bg-[#0F172A]/95 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-1.5">
          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-tight">
            {meta.title}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
            {meta.disclaimer}
          </p>
        </div>
      </div>

      {/* Optional compact Expand button top-right */}
      {compact && onExpandFull && (
        <button
          type="button"
          onClick={onExpandFull}
          className="absolute top-3 right-3 px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
        >
          Full Studio
        </button>
      )}

      {/* Selected part & conversation sync card (bottom-left/above dock in full studio) */}
      {!compact && activePart && (
        <div className="absolute top-20 left-3 max-w-xs bg-white/95 dark:bg-[#0F172A]/95 border border-slate-200 dark:border-slate-700 rounded-md p-3.5 text-xs space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-900 dark:text-slate-100">{activePart.label}</span>
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: activePart.colorHex }}
              aria-hidden="true"
            />
          </div>
          <p className="text-[11px] text-teal-700 dark:text-teal-400 font-medium">{activePart.system}</p>
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{activePart.clinicalNote}</p>
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
            <strong className="text-slate-700 dark:text-slate-300">Evidence focus:</strong> {activePart.evidenceFocus}
          </div>
          {syncNote && (
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px] text-blue-700 dark:text-blue-400">
              <strong>Synced from chat:</strong> {syncNote}
            </div>
          )}
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 w-[min(860px,94%)] flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="mb-1 inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-t-md text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
        >
          {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          {dockOpen ? 'Hide Controls' : 'Show Controls'}
        </button>

        {dockOpen && (
          <div className="w-full bg-white/95 dark:bg-[#0F172A]/95 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2.5 flex flex-wrap items-center justify-between gap-3">
            {/* Model switcher */}
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-md">
              {(['heart', 'molecule', 'lungs'] as Model3DId[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    onSelectModel(m);
                    onSelectPart(MODEL_3D_CATALOG[m].parts[0].id);
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                    modelId === m
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {m === 'heart' ? 'Heart' : m === 'molecule' ? 'Drug Target' : 'Lungs'}
                </button>
              ))}
            </div>

            {/* Part selector */}
            <select
              value={activePart.id}
              onChange={(e) => onSelectPart(e.target.value)}
              aria-label="Inspect anatomical or molecular part"
              className="h-8 px-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-100"
            >
              {meta.parts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>

            {/* Exploded view slider */}
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span className="whitespace-nowrap">Explode</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={explode}
                onChange={(e) => setExplode(Number(e.target.value))}
                className="w-20 accent-teal-700 cursor-pointer"
              />
            </label>

            {/* Play/pause + Reset */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                aria-label={playing ? 'Pause animation' : 'Play animation'}
                className="h-8 px-2.5 inline-flex items-center gap-1 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {playing ? 'Pause' : 'Play'}
              </button>
              <button
                type="button"
                onClick={() => resetCameraRef.current?.()}
                aria-label="Reset camera view"
                className="h-8 px-2 inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
