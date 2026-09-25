import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';

// === 全局状态 ===
const state = {
  currentModel: null,
  modelParts: [],
  boundingBox: null,
  modelSize: { x: 0, y: 0, z: 0, diagonal: 0 },
  unit: 'mm',
  unitScale: 1.0, // 1 mm = 1 unit by CAD standard
  showDimensions: true,
  renderMode: 'edges', // edges, shaded, wireframe, xray
  clippingActive: false,
  clipPlane: null,
  clipAxis: 'z',
  clipInvert: false,
  clipProgress: 0.5,
  explodeProgress: 0.0,
  measureActive: false,
  measureStep: 0,
  measureP1: null,
  measureP2: null,
  loadedFiles: [],
  activeFileId: null,
  measureMarkers: [],
  measureLine: null,
  viewCubeDragging: false
};

// === DOM 元素缓存 ===
const canvas = document.getElementById('webgl-canvas');
const container = document.getElementById('viewport-container');
const dropZone = document.getElementById('drop-zone-overlay');
const emptyCard = document.querySelector('.empty-state-card');
const loadingOverlay = document.getElementById('loading-overlay');
const loadingTitle = document.getElementById('loading-title');
const loadingDetail = document.getElementById('loading-detail');
const progressBarFill = document.getElementById('progress-bar-fill');
const fileInput = document.getElementById('file-input');
const fileTabsContainer = document.getElementById('file-tabs-container');
const fileTabsList = document.getElementById('file-tabs-list');
const btnAddFileTab = document.getElementById('btn-add-file-tab');
const dimContainer = document.getElementById('dimension-labels-container');
const sidebar = document.getElementById('sidebar');

// === Three.js 核心初始化 ===
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf8fafc);

const camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.1, 100000);
camera.position.set(200, 200, 200);

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: true,
  preserveDrawingBuffer: true,
  powerPreference: 'high-performance'
});
renderer.setSize(container.clientWidth, container.clientHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.localClippingEnabled = true;

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.screenSpacePanning = true;

// === 灯光设置 (工业白蓝高明度柔和光影) ===
const ambientLight = new THREE.AmbientLight(0xffffff, 0.75);
scene.add(ambientLight);

const dirLight1 = new THREE.DirectionalLight(0xffffff, 0.85);
dirLight1.position.set(300, 400, 300);
dirLight1.castShadow = true;
dirLight1.shadow.mapSize.width = 2048;
dirLight1.shadow.mapSize.height = 2048;
dirLight1.shadow.bias = -0.0005;
dirLight1.shadow.normalBias = 0.04;
scene.add(dirLight1);

const dirLight2 = new THREE.DirectionalLight(0xdbeafe, 0.4);
dirLight2.position.set(-300, -200, -300);
scene.add(dirLight2);

// === 辅助网格与坐标轴 ===
let gridHelper = new THREE.GridHelper(400, 40, 0x93c5fd, 0xe2e8f0);
gridHelper.position.y = -0.1;
scene.add(gridHelper);

let axesHelper = new THREE.AxesHelper(60);
scene.add(axesHelper);

// === 尺寸标注 3D 组 ===
const dimensionsGroup = new THREE.Group();
scene.add(dimensionsGroup);

// === 测量 3D 组 ===
const measureGroup = new THREE.Group();
scene.add(measureGroup);

// === 剖切平面 ===
const clipPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
state.clipPlane = clipPlane;

// === 尺寸标签 DOM 引用 ===
let dimTagX = null;
let dimTagY = null;
let dimTagZ = null;

function createDimensionTags() {
  dimContainer.innerHTML = '';
  
  dimTagX = document.createElement('div');
  dimTagX.className = 'dim-tag dim-tag-x';
  dimTagX.innerHTML = '长 (X): 0.00 mm';
  dimContainer.appendChild(dimTagX);

  dimTagY = document.createElement('div');
  dimTagY.className = 'dim-tag dim-tag-y';
  dimTagY.innerHTML = '宽 (Y): 0.00 mm';
  dimContainer.appendChild(dimTagY);

  dimTagZ = document.createElement('div');
  dimTagZ.className = 'dim-tag dim-tag-z';
  dimTagZ.innerHTML = '高 (Z): 0.00 mm';
  dimContainer.appendChild(dimTagZ);
}
createDimensionTags();

// === 动态尺寸位置计算 ===
let dimPosWorldX = new THREE.Vector3();
let dimPosWorldY = new THREE.Vector3();
let dimPosWorldZ = new THREE.Vector3();

// === OpenCASCADE 引擎初始化 (用于 .stp / .step) ===
let occtInstance = null;

async function initOcct() {
  if (occtInstance) return occtInstance;
  try {
    const getFn = () => window.occtimportjs || globalThis.occtimportjs || (typeof occtimportjs !== 'undefined' ? occtimportjs : null);
    let fn = getFn();
    if (!fn) {
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = './libs/occt-import-js.js';
        script.onload = resolve;
        script.onerror = reject;
        document.head.appendChild(script);
      });
      fn = getFn();
    }
    if (!fn) {
      throw new Error('occtimportjs is not defined');
    }
    occtInstance = await fn({
      locateFile: (path) => './libs/' + path
    });
    return occtInstance;
  } catch (err) {
    console.error('Failed to init occt-import-js:', err);
    throw err;
  }
}

// === 3D 图纸解析核心 (STEP / STL / OBJ) ===
async function parseModelData(fileName, rawBuffer) {
  const ext = fileName.split('.').pop().toLowerCase();

  // 兼容各种 Buffer / ArrayBuffer / Uint8Array 格式
  let uint8Array;
  if (rawBuffer instanceof Uint8Array) {
    uint8Array = rawBuffer;
  } else if (rawBuffer instanceof ArrayBuffer) {
    uint8Array = new Uint8Array(rawBuffer);
  } else if (rawBuffer && rawBuffer.buffer instanceof ArrayBuffer) {
    uint8Array = new Uint8Array(rawBuffer.buffer, rawBuffer.byteOffset || 0, rawBuffer.byteLength || rawBuffer.length);
  } else if (rawBuffer && rawBuffer.data) {
    uint8Array = new Uint8Array(rawBuffer.data);
  } else {
    uint8Array = new Uint8Array(rawBuffer);
  }

  let modelGroup = new THREE.Group();
  modelGroup.name = fileName;
  let modelParts = [];

  if (ext === 'stp' || ext === 'step') {
    updateLoadingDetail('OpenCASCADE 正在解析 STEP B-Rep 曲线与曲面...');
    const occt = await initOcct();

    // 高精度三角剖分参数 (与专业 CAD 查看器标准一致)
    const params = {
      linearUnit: 'millimeter',
      linearDeflectionType: 'bounding_box_ratio',
      linearDeflection: 0.001,
      angularDeflection: 0.5
    };

    const result = occt.ReadStepFile(uint8Array, params);

    if (!result || !result.success || !result.meshes || result.meshes.length === 0) {
      throw new Error('STEP 文件解析失败或未包含有效网格数据');
    }

    updateLoadingDetail(`成功解析 ${result.meshes.length} 个构件，正在构建材质与 CAD 轮廓...`);

    const outlineMaterial = new THREE.LineBasicMaterial({
      color: 0x1e293b,
      linewidth: 1,
      clippingPlanes: state.clippingActive ? [state.clipPlane] : []
    });

    result.meshes.forEach((meshData, index) => {
      const geometry = new THREE.BufferGeometry();
      const positions = new Float32Array(meshData.attributes.position.array);
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

      if (meshData.attributes.normal) {
        const normals = new Float32Array(meshData.attributes.normal.array);
        geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      } else {
        geometry.computeVertexNormals();
      }

      const indices = new Uint32Array(meshData.index.array);
      geometry.setIndex(new THREE.BufferAttribute(indices, 1));

      // 提取 CAD 模型原始颜色 (优先使用 CAD 文件中定义的构件颜色，若无则使用工业冷灰)
      let defaultColor = new THREE.Color(0xb0bec5);
      if (meshData.color) {
        defaultColor = new THREE.Color(meshData.color[0], meshData.color[1], meshData.color[2]);
      }

      const defaultMaterial = new THREE.MeshStandardMaterial({
        color: defaultColor,
        metalness: 0.15,
        roughness: 0.45,
        side: THREE.DoubleSide,
        clippingPlanes: state.clippingActive ? [state.clipPlane] : [],
        polygonOffset: true,
        polygonOffsetFactor: 1.0,
        polygonOffsetUnits: 1.0
      });

      let materials = [defaultMaterial];
      const edgesGroup = new THREE.Group();
      edgesGroup.name = `${meshData.name || 'part'}_edges`;

      // 完美还原 STEP B-Rep 拓扑面色彩与轮廓线
      if (meshData.brep_faces && meshData.brep_faces.length > 0) {
        for (let face of meshData.brep_faces) {
          const faceColor = face.color
            ? new THREE.Color(face.color[0], face.color[1], face.color[2])
            : defaultColor;
          materials.push(new THREE.MeshStandardMaterial({
            color: faceColor,
            metalness: 0.15,
            roughness: 0.45,
            side: THREE.DoubleSide,
            clippingPlanes: state.clippingActive ? [state.clipPlane] : [],
            polygonOffset: true,
            polygonOffsetFactor: 1.0,
            polygonOffsetUnits: 1.0
          }));
        }

        const triangleCount = indices.length / 3;
        let triangleIndex = 0;
        let faceColorGroupIndex = 0;

        while (triangleIndex < triangleCount) {
          const firstIndex = triangleIndex;
          let lastIndex = null;
          let materialIndex = null;

          if (faceColorGroupIndex >= meshData.brep_faces.length) {
            lastIndex = triangleCount;
            materialIndex = 0;
          } else if (triangleIndex < meshData.brep_faces[faceColorGroupIndex].first) {
            lastIndex = meshData.brep_faces[faceColorGroupIndex].first;
            materialIndex = 0;
          } else {
            lastIndex = meshData.brep_faces[faceColorGroupIndex].last + 1;
            materialIndex = faceColorGroupIndex + 1;
            faceColorGroupIndex++;
          }

          geometry.addGroup(firstIndex * 3, (lastIndex - firstIndex) * 3, materialIndex);
          triangleIndex = lastIndex;

          // 生成每个 B-Rep 面真正的 CAD 外边缘特征线，彻底消除圆柱/曲面上的伪三角形折痕
          const innerGeometry = new THREE.BufferGeometry();
          innerGeometry.setAttribute('position', geometry.attributes.position);
          if (meshData.attributes.normal) {
            innerGeometry.setAttribute('normal', geometry.attributes.normal);
          }
          innerGeometry.setIndex(new THREE.BufferAttribute(indices.slice(firstIndex * 3, lastIndex * 3), 1));
          const innerEdgesGeom = new THREE.EdgesGeometry(innerGeometry, 180);
          if (innerEdgesGeom.attributes.position && innerEdgesGeom.attributes.position.count > 0) {
            const edgeLine = new THREE.LineSegments(innerEdgesGeom, outlineMaterial);
            edgesGroup.add(edgeLine);
          }
        }
      } else {
        const edgesGeom = new THREE.EdgesGeometry(geometry, 35);
        const edgeLine = new THREE.LineSegments(edgesGeom, outlineMaterial);
        edgesGroup.add(edgeLine);
      }

      const mesh = new THREE.Mesh(geometry, materials.length > 1 ? materials : materials[0]);
      mesh.name = meshData.name || `零件_${index + 1}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      if (edgesGroup.children.length > 0) {
        edgesGroup.renderOrder = mesh.renderOrder + 1;
        mesh.add(edgesGroup);
      }

      modelGroup.add(mesh);

      geometry.computeBoundingBox();
      const partCenter = new THREE.Vector3();
      geometry.boundingBox.getCenter(partCenter);

      modelParts.push({
        id: index,
        name: mesh.name,
        mesh: mesh,
        edges: edgesGroup,
        originalPos: mesh.position.clone(),
        center: partCenter,
        color: defaultColor,
        visible: true
      });
    });

  } else if (ext === 'stl') {
    updateLoadingDetail('正在解析 STL 三角网格...');
    const loader = new STLLoader();
    const arrayBuffer = uint8Array.buffer.slice(uint8Array.byteOffset, uint8Array.byteOffset + uint8Array.byteLength);
    const geometry = loader.parse(arrayBuffer);
    geometry.computeVertexNormals();

    const material = new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      metalness: 0.15,
      roughness: 0.45,
      clippingPlanes: state.clippingActive ? [state.clipPlane] : [],
      side: THREE.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: 1.0,
      polygonOffsetUnits: 1.0
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = fileName;
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const edgesGeom = new THREE.EdgesGeometry(geometry, 35);
    const edgeMaterial = new THREE.LineBasicMaterial({
      color: 0x1e293b,
      clippingPlanes: state.clippingActive ? [state.clipPlane] : []
    });
    const edgeLines = new THREE.LineSegments(edgesGeom, edgeMaterial);
    mesh.add(edgeLines);

    modelGroup.add(mesh);
    modelParts = [{
      id: 0,
      name: fileName,
      mesh: mesh,
      edges: edgeLines,
      originalPos: mesh.position.clone(),
      center: new THREE.Vector3(),
      color: 0x3b82f6,
      visible: true
    }];

  } else if (ext === 'obj') {
    updateLoadingDetail('正在解析 OBJ 几何模型...');
    const textDecoder = new TextDecoder('utf-8');
    const objText = textDecoder.decode(uint8Array);
    const loader = new OBJLoader();
    const obj = loader.parse(objText);

    modelParts = [];
    let pIdx = 0;
    obj.traverse((child) => {
      if (child.isMesh) {
        child.material = new THREE.MeshStandardMaterial({
          color: 0x60a5fa,
          metalness: 0.15,
          roughness: 0.45,
          clippingPlanes: state.clippingActive ? [state.clipPlane] : [],
          side: THREE.FrontSide,
          polygonOffset: true,
          polygonOffsetFactor: 1.0,
          polygonOffsetUnits: 1.0
        });
        child.castShadow = true;
        child.receiveShadow = true;

        const edgesGeom = new THREE.EdgesGeometry(child.geometry, 35);
        const edgeMaterial = new THREE.LineBasicMaterial({
          color: 0x1e293b,
          clippingPlanes: state.clippingActive ? [state.clipPlane] : []
        });
        const edgeLines = new THREE.LineSegments(edgesGeom, edgeMaterial);
        child.add(edgeLines);

        modelParts.push({
          id: pIdx++,
          name: child.name || `构件_${pIdx}`,
          mesh: child,
          edges: edgeLines,
          originalPos: child.position.clone(),
          center: new THREE.Vector3(),
          color: 0x60a5fa,
          visible: true
        });
      }
    });
    modelGroup = obj;
  }

  // 居中模型
  const box = new THREE.Box3().setFromObject(modelGroup);
  const center = new THREE.Vector3();
  box.getCenter(center);
  modelGroup.position.sub(center);

  // 重新计算居中后的包围盒与尺寸
  box.setFromObject(modelGroup);
  const size = new THREE.Vector3();
  box.getSize(size);

  return {
    modelGroup,
    modelParts,
    boundingBox: box,
    modelSize: {
      x: size.x,
      y: size.y,
      z: size.z,
      diagonal: size.length()
    }
  };
}

// === 添加图纸到项目 (支持多图纸并存切换) ===
async function addFileToProject(fileName, rawBuffer, filePath) {
  // 若已加载同名文件，直接切换到该文件
  const existing = state.loadedFiles.find(f => f.fileName === fileName);
  if (existing) {
    switchActiveFile(existing.id);
    return;
  }

  showLoading('正在解析图纸...', '正在分析文件几何拓扑结构...');

  try {
    const data = await parseModelData(fileName, rawBuffer);
    const fileId = 'file_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);

    // 默认先隐藏加入场景
    data.modelGroup.visible = false;
    scene.add(data.modelGroup);

    const fileEntry = {
      id: fileId,
      fileName,
      filePath: filePath || '',
      size: rawBuffer.byteLength || rawBuffer.length || 0,
      modelGroup: data.modelGroup,
      modelParts: data.modelParts,
      boundingBox: data.boundingBox,
      modelSize: data.modelSize
    };

    state.loadedFiles.push(fileEntry);
    renderFileTabs();
    switchActiveFile(fileId);
    hideLoading();
  } catch (err) {
    console.error('File load error:', err);
    hideLoading();
    alert('打开文件失败: ' + (err.message || '未知错误，请检查图纸格式'));
  }
}

// === 切换当前查看的图纸文件 ===
function switchActiveFile(fileId) {
  const file = state.loadedFiles.find(f => f.id === fileId);
  if (!file) return;

  // 隐藏其他模型，只展示当前选中的模型
  state.loadedFiles.forEach(f => {
    if (f.modelGroup) {
      f.modelGroup.visible = (f.id === fileId);
    }
  });

  state.activeFileId = fileId;
  state.currentModel = file.modelGroup;
  state.modelParts = file.modelParts;
  state.boundingBox = file.boundingBox;
  state.modelSize = file.modelSize;

  // 调整辅助网格地面
  gridHelper.position.y = file.boundingBox.min.y - 0.5;
  const maxDim = Math.max(file.modelSize.x, file.modelSize.y, file.modelSize.z);
  gridHelper.scale.set(maxDim / 100, 1, maxDim / 100);

  // 更新剖切平面
  updateClippingPlane();

  // 构建 3D 尺寸标注
  build3DDimensionBox();

  // 更新右侧规格面板数值
  updateSpecsPanel();

  // 渲染当前零件树
  renderPartTree();

  // 更新标签高亮
  renderFileTabs();

  // 隐藏空状态提示
  dropZone.style.display = 'none';

  // 自适应最佳相机视角
  fitCameraToModel();

  // 应用当前渲染模式
  applyRenderMode(state.renderMode);
}

// === 移除/关闭图纸文件 ===
function removeFile(fileId) {
  const index = state.loadedFiles.findIndex(f => f.id === fileId);
  if (index === -1) return;

  const [removed] = state.loadedFiles.splice(index, 1);
  if (removed.modelGroup) {
    scene.remove(removed.modelGroup);
    removed.modelGroup.traverse(child => {
      if (child.isMesh) {
        child.geometry.dispose();
        if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
        else child.material.dispose();
      }
    });
  }

  if (state.loadedFiles.length > 0) {
    const nextIndex = Math.min(index, state.loadedFiles.length - 1);
    switchActiveFile(state.loadedFiles[nextIndex].id);
  } else {
    state.activeFileId = null;
    state.currentModel = null;
    state.modelParts = [];
    state.boundingBox = null;
    state.modelSize = { x: 0, y: 0, z: 0, diagonal: 0 };
    dimensionsGroup.clear();
    measureGroup.clear();
    dimTagX.style.display = 'none';
    dimTagY.style.display = 'none';
    dimTagZ.style.display = 'none';
    dropZone.style.display = 'flex';
    fileTabsContainer.style.display = 'none';
    renderPartTree();
    updateSpecsPanel();
  }
  renderFileTabs();
}

// === 渲染多图纸切换标签栏 ===
function renderFileTabs() {
  if (!fileTabsContainer || !fileTabsList) return;

  if (state.loadedFiles.length === 0) {
    fileTabsContainer.style.display = 'none';
    return;
  }

  fileTabsContainer.style.display = 'flex';
  fileTabsList.innerHTML = '';

  state.loadedFiles.forEach(file => {
    const tab = document.createElement('div');
    tab.className = 'file-tab' + (file.id === state.activeFileId ? ' active' : '');
    tab.title = `${file.fileName} (${(file.size / (1024 * 1024)).toFixed(2)} MB)`;

    const nameSpan = document.createElement('span');
    nameSpan.className = 'file-tab-name';
    nameSpan.textContent = file.fileName;

    const closeBtn = document.createElement('button');
    closeBtn.className = 'btn-close-tab';
    closeBtn.title = '关闭此图纸';
    closeBtn.innerHTML = '&times;';
    closeBtn.onclick = (e) => {
      e.stopPropagation();
      removeFile(file.id);
    };

    tab.appendChild(nameSpan);
    tab.appendChild(closeBtn);

    tab.onclick = () => {
      if (file.id !== state.activeFileId) {
        switchActiveFile(file.id);
      }
    };

    fileTabsList.appendChild(tab);
  });
}

// === 居中与尺寸计算核心 (产品长宽高) ===
function processModelGeometry(modelGroup) {
  // 计算整体包围盒
  const box = new THREE.Box3().setFromObject(modelGroup);
  
  if (box.isEmpty()) {
    console.warn('Empty bounding box');
    return;
  }

  // 计算中心并平移到场景原点 (0, 0, 0)
  const center = new THREE.Vector3();
  box.getCenter(center);
  modelGroup.position.sub(center);

  // 重新计算居中后的包围盒
  box.setFromObject(modelGroup);
  state.boundingBox = box;

  const size = new THREE.Vector3();
  box.getSize(size);
  state.modelSize = {
    x: size.x,
    y: size.y,
    z: size.z,
    diagonal: size.length()
  };

  // 调整辅助网格地面高度
  gridHelper.position.y = box.min.y - 0.5;
  const maxDim = Math.max(size.x, size.y, size.z);
  gridHelper.scale.set(maxDim / 100, 1, maxDim / 100);

  // 更新剖切平面位置范围
  updateClippingPlane();

  // 构建 3D 尺寸标注线条
  build3DDimensionBox();

  // 更新右侧规格面板数值
  updateSpecsPanel();
}

// === 构建 3D 尺寸标注盒与辅助线 (用户核心需求) ===
function build3DDimensionBox() {
  dimensionsGroup.clear();

  if (!state.boundingBox || !state.showDimensions) {
    dimTagX.style.display = 'none';
    dimTagY.style.display = 'none';
    dimTagZ.style.display = 'none';
    return;
  }

  const box = state.boundingBox;
  const min = box.min;
  const max = box.max;
  const offset = Math.max(state.modelSize.diagonal * 0.04, 4); // 标注线向外偏移量

  // 尺寸线条材质
  const lineMatX = new THREE.LineBasicMaterial({ color: 0x2563eb, linewidth: 2 });
  const lineMatY = new THREE.LineBasicMaterial({ color: 0x059669, linewidth: 2 });
  const lineMatZ = new THREE.LineBasicMaterial({ color: 0xd97706, linewidth: 2 });
  const boxMat = new THREE.LineDashedMaterial({
    color: 0x94a3b8,
    dashSize: 3,
    gapSize: 2,
    linewidth: 1
  });

  // 1. 虚线包围盒
  const boxHelper = new THREE.Box3Helper(box, 0x94a3b8);
  dimensionsGroup.add(boxHelper);

  // 2. X 轴尺寸线 (底部前侧)
  const xY = min.y - offset;
  const xZ = max.z + offset;
  const xPoints = [
    new THREE.Vector3(min.x, xY, xZ),
    new THREE.Vector3(max.x, xY, xZ)
  ];
  const xGeom = new THREE.BufferGeometry().setFromPoints(xPoints);
  const xLine = new THREE.Line(xGeom, lineMatX);
  dimensionsGroup.add(xLine);

  // X 尺寸引线 (Witness lines)
  const xWitnessGeom = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(min.x, min.y, max.z),
    new THREE.Vector3(min.x, xY - 2, xZ),
    new THREE.Vector3(max.x, min.y, max.z),
    new THREE.Vector3(max.x, xY - 2, xZ)
  ]);
  dimensionsGroup.add(new THREE.LineSegments(xWitnessGeom, new THREE.LineBasicMaterial({ color: 0x94a3b8 })));
  dimPosWorldX.set((min.x + max.x) / 2, xY, xZ);

  // 3. Y 轴尺寸线 (底部右侧)
  const yX = max.x + offset;
  const yZ = min.z - offset;
  const yPoints = [
    new THREE.Vector3(yX, min.y, min.z),
    new THREE.Vector3(yX, min.y, max.z)
  ];
  const yGeom = new THREE.BufferGeometry().setFromPoints(yPoints);
  const yLine = new THREE.Line(yGeom, lineMatY);
  dimensionsGroup.add(yLine);

  // Y 尺寸引线
  const yWitnessGeom = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(max.x, min.y, min.z),
    new THREE.Vector3(yX + 2, min.y, min.z),
    new THREE.Vector3(max.x, min.y, max.z),
    new THREE.Vector3(yX + 2, min.y, max.z)
  ]);
  dimensionsGroup.add(new THREE.LineSegments(yWitnessGeom, new THREE.LineBasicMaterial({ color: 0x94a3b8 })));
  dimPosWorldY.set(yX, min.y, (min.z + max.z) / 2);

  // 4. Z 轴尺寸线 (左后侧立柱)
  const zX = min.x - offset;
  const zZ = min.z - offset;
  const zPoints = [
    new THREE.Vector3(zX, min.y, zZ),
    new THREE.Vector3(zX, max.y, zZ)
  ];
  const zGeom = new THREE.BufferGeometry().setFromPoints(zPoints);
  const zLine = new THREE.Line(zGeom, lineMatZ);
  dimensionsGroup.add(zLine);

  // Z 尺寸引线
  const zWitnessGeom = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(min.x, min.y, min.z),
    new THREE.Vector3(zX - 2, min.y, zZ),
    new THREE.Vector3(min.x, max.y, min.z),
    new THREE.Vector3(zX - 2, max.y, zZ)
  ]);
  dimensionsGroup.add(new THREE.LineSegments(zWitnessGeom, new THREE.LineBasicMaterial({ color: 0x94a3b8 })));
  dimPosWorldZ.set(zX, (min.y + max.y) / 2, zZ);

  // 显示 HTML 标签
  dimTagX.style.display = 'block';
  dimTagY.style.display = 'block';
  dimTagZ.style.display = 'block';
  updateDimensionTagTexts();
}

// === 更新 3D 尺寸标签文本 (支持单位转换) ===
function updateDimensionTagTexts() {
  const scale = state.unitScale;
  const u = state.unit;
  const xVal = (state.modelSize.x * scale).toFixed(2);
  const yVal = (state.modelSize.y * scale).toFixed(2);
  const zVal = (state.modelSize.z * scale).toFixed(2);

  if (dimTagX) dimTagX.innerHTML = `长 (X): ${xVal} ${u}`;
  if (dimTagY) dimTagY.innerHTML = `宽 (Y): ${yVal} ${u}`;
  if (dimTagZ) dimTagZ.innerHTML = `高 (Z): ${zVal} ${u}`;
}

// === 更新屏幕坐标映射 (让 3D 尺寸标签跟随三维模型转动) ===
function updateDimensionTagsPosition() {
  if (!state.showDimensions || !state.boundingBox) return;

  const w = container.clientWidth;
  const h = container.clientHeight;

  const projectToScreen = (worldPos, tagElem) => {
    const v = worldPos.clone().project(camera);
    // 判断是否在相机背面
    if (v.z > 1) {
      tagElem.style.display = 'none';
      return;
    }
    tagElem.style.display = 'block';
    const x = (v.x * 0.5 + 0.5) * w;
    const y = (-(v.y * 0.5) + 0.5) * h;
    tagElem.style.left = `${x}px`;
    tagElem.style.top = `${y}px`;
  };

  projectToScreen(dimPosWorldX, dimTagX);
  projectToScreen(dimPosWorldY, dimTagY);
  projectToScreen(dimPosWorldZ, dimTagZ);
}

// === 更新右侧面板规格统计 ===
function updateSpecsPanel() {
  const scale = state.unitScale;
  const u = state.unit;

  document.getElementById('dim-val-x').textContent = `${(state.modelSize.x * scale).toFixed(2)} ${u}`;
  document.getElementById('dim-val-y').textContent = `${(state.modelSize.y * scale).toFixed(2)} ${u}`;
  document.getElementById('dim-val-z').textContent = `${(state.modelSize.z * scale).toFixed(2)} ${u}`;
  document.getElementById('dim-val-diag').textContent = `${(state.modelSize.diagonal * scale).toFixed(2)} ${u}`;

  let totalTriangles = 0;
  let totalVertices = 0;

  state.modelParts.forEach((part) => {
    const geom = part.mesh.geometry;
    if (geom.index) {
      totalTriangles += geom.index.count / 3;
    } else if (geom.attributes.position) {
      totalTriangles += geom.attributes.position.count / 3;
    }
    if (geom.attributes.position) {
      totalVertices += geom.attributes.position.count;
    }
  });

  document.getElementById('stat-parts').textContent = state.modelParts.length;
  document.getElementById('stat-triangles').textContent = totalTriangles.toLocaleString();
  document.getElementById('stat-vertices').textContent = totalVertices.toLocaleString();

  // 包络盒体积
  const vol = (state.modelSize.x * state.modelSize.y * state.modelSize.z * Math.pow(scale, 3)).toFixed(1);
  document.getElementById('stat-volume').textContent = `${vol} ${u}³`;

  // 表面积估算 (包络盒表面积)
  const area = (2 * (state.modelSize.x * state.modelSize.y + state.modelSize.y * state.modelSize.z + state.modelSize.x * state.modelSize.z) * Math.pow(scale, 2)).toFixed(1);
  document.getElementById('stat-area').textContent = `≈ ${area} ${u}²`;
}

// === 单位切换 ===
document.getElementById('unit-select').addEventListener('change', (e) => {
  state.unit = e.target.value;
  switch (state.unit) {
    case 'mm': state.unitScale = 1.0; break;
    case 'cm': state.unitScale = 0.1; break;
    case 'm': state.unitScale = 0.001; break;
    case 'in': state.unitScale = 1.0 / 25.4; break;
  }
  updateDimensionTagTexts();
  updateSpecsPanel();
});

// === 自动尺寸标注切换按钮 (核心功能) ===
const btnAutoDim = document.getElementById('btn-auto-dimensions');
const btnToggleBox = document.getElementById('btn-toggle-box');

function toggleDimensions() {
  state.showDimensions = !state.showDimensions;
  if (state.showDimensions) {
    btnAutoDim.classList.add('active-highlight');
    btnToggleBox.classList.add('btn-primary');
    btnToggleBox.classList.remove('btn-secondary');
    btnToggleBox.textContent = '隐藏 3D 尺寸标注框';
    build3DDimensionBox();
  } else {
    btnAutoDim.classList.remove('active-highlight');
    btnToggleBox.classList.remove('btn-primary');
    btnToggleBox.classList.add('btn-secondary');
    btnToggleBox.textContent = '显示 3D 尺寸标注框';
    dimensionsGroup.clear();
    dimTagX.style.display = 'none';
    dimTagY.style.display = 'none';
    dimTagZ.style.display = 'none';
  }
}

btnAutoDim.addEventListener('click', toggleDimensions);
btnToggleBox.addEventListener('click', toggleDimensions);

// === 渲染模式切换 ===
function applyRenderMode(mode) {
  state.renderMode = mode;
  document.getElementById('label-render-mode').textContent = {
    'edges': '带边着色',
    'shaded': '纯实体',
    'wireframe': '纯线框',
    'xray': 'X光透视'
  }[mode];

  document.querySelectorAll('.dropdown-item[data-mode]').forEach(item => {
    item.classList.toggle('active', item.dataset.mode === mode);
  });

  state.modelParts.forEach(part => {
    const mesh = part.mesh;
    const edges = part.edges;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

    mats.forEach(mat => {
      if (mode === 'edges') {
        mat.wireframe = false;
        mat.transparent = false;
        mat.opacity = 1.0;
      } else if (mode === 'shaded') {
        mat.wireframe = false;
        mat.transparent = false;
        mat.opacity = 1.0;
      } else if (mode === 'wireframe') {
        mat.wireframe = true;
        mat.transparent = false;
        mat.opacity = 1.0;
      } else if (mode === 'xray') {
        mat.wireframe = false;
        mat.transparent = true;
        mat.opacity = 0.35;
        mat.depthWrite = false;
      }
    });

    if (edges) {
      edges.visible = (mode === 'edges' || mode === 'xray');
    }
  });
}

// === 下拉菜单交互优化 (支持点击展开/外部点击收起) ===
document.querySelectorAll('.tool-dropdown-container').forEach(container => {
  const btn = container.querySelector('.tool-btn');
  if (btn) {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = container.classList.contains('open');
      document.querySelectorAll('.tool-dropdown-container').forEach(c => c.classList.remove('open'));
      if (!isOpen) {
        container.classList.add('open');
      }
    });
  }
});

// 点击空白区域自动收起所有下拉菜单
document.addEventListener('click', () => {
  document.querySelectorAll('.tool-dropdown-container').forEach(c => c.classList.remove('open'));
});

document.querySelectorAll('.dropdown-item[data-mode]').forEach(item => {
  item.addEventListener('click', (e) => {
    e.stopPropagation();
    applyRenderMode(item.dataset.mode);
    item.closest('.tool-dropdown-container')?.classList.remove('open');
  });
});

// === 剖切功能 (Cross Section) ===
function updateClippingPlane() {
  if (!state.boundingBox) return;

  const box = state.boundingBox;
  const normal = new THREE.Vector3();
  let min = 0, max = 0;

  if (state.clipAxis === 'x') {
    normal.set(state.clipInvert ? 1 : -1, 0, 0);
    min = box.min.x; max = box.max.x;
  } else if (state.clipAxis === 'y') {
    normal.set(0, state.clipInvert ? 1 : -1, 0);
    min = box.min.y; max = box.max.y;
  } else {
    normal.set(0, 0, state.clipInvert ? 1 : -1);
    min = box.min.z; max = box.max.z;
  }

  state.clipPlane.normal.copy(normal);
  // 线性插值剖切距离
  const constant = min + (max - min) * state.clipProgress;
  state.clipPlane.constant = state.clipInvert ? -constant : constant;
}

const btnSectionTool = document.getElementById('btn-section-tool');
const checkSectionActive = document.getElementById('check-section-active');
const sectionSlider = document.getElementById('section-slider');
const sectionSliderVal = document.getElementById('section-slider-val');
const checkSectionInvert = document.getElementById('check-section-invert');

function toggleSection(active) {
  state.clippingActive = active;
  checkSectionActive.checked = active;
  btnSectionTool.classList.toggle('active-highlight', active);

  state.modelParts.forEach(part => {
    const mats = Array.isArray(part.mesh.material) ? part.mesh.material : [part.mesh.material];
    mats.forEach(mat => {
      mat.clippingPlanes = active ? [state.clipPlane] : [];
    });
    if (part.edges) {
      part.edges.traverse(child => {
        if (child.material) {
          child.material.clippingPlanes = active ? [state.clipPlane] : [];
        }
      });
    }
  });

  if (active) updateClippingPlane();
}

btnSectionTool.addEventListener('click', () => {
  toggleSection(!state.clippingActive);
  // 自动切换到剖切控制选项卡
  if (state.clippingActive) {
    switchSidebarTab('tab-controls');
  }
});

checkSectionActive.addEventListener('change', (e) => {
  toggleSection(e.target.checked);
});

sectionSlider.addEventListener('input', (e) => {
  state.clipProgress = e.target.value / 100;
  sectionSliderVal.textContent = `${e.target.value}%`;
  updateClippingPlane();
});

checkSectionInvert.addEventListener('change', (e) => {
  state.clipInvert = e.target.checked;
  updateClippingPlane();
});

document.querySelectorAll('input[name="section-axis"]').forEach(radio => {
  radio.addEventListener('change', (e) => {
    state.clipAxis = e.target.value;
    updateClippingPlane();
  });
});

// === 装配体爆炸图功能 (Exploded View) ===
const btnExplodeTool = document.getElementById('btn-explode-tool');
const explodeSlider = document.getElementById('explode-slider');
const explodeSliderVal = document.getElementById('explode-slider-val');

function applyExplosion(factor) {
  state.explodeProgress = factor;
  const maxDim = state.modelSize.diagonal || 100;
  const maxOffset = maxDim * 0.8;

  state.modelParts.forEach(part => {
    // 零件中心相对于模型中心的向量
    const dir = part.center.clone().normalize();
    if (dir.lengthSq() < 0.001) {
      dir.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    }
    const offset = dir.multiplyScalar(factor * maxOffset);
    part.mesh.position.copy(part.originalPos).add(offset);
  });
}

explodeSlider.addEventListener('input', (e) => {
  const val = e.target.value / 100;
  explodeSliderVal.textContent = `${e.target.value}%`;
  applyExplosion(val);
  btnExplodeTool.classList.toggle('active-highlight', val > 0);
});

btnExplodeTool.addEventListener('click', () => {
  switchSidebarTab('tab-controls');
});

// === 点对点精准测距工具 ===
const btnMeasure = document.getElementById('btn-measure-tool');
const measureTip = document.getElementById('measure-tip');
const measureTipText = document.getElementById('measure-tip-text');
const btnCancelMeasure = document.getElementById('btn-cancel-measure');
const cardMeasureResult = document.getElementById('card-measure-result');
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();

function startMeasure() {
  state.measureActive = true;
  state.measureStep = 1;
  state.measureP1 = null;
  state.measureP2 = null;
  btnMeasure.classList.add('active-highlight');
  measureTip.style.display = 'flex';
  measureTipText.textContent = '请在模型表面点击第 1 个点';
  measureGroup.clear();
}

function stopMeasure() {
  state.measureActive = false;
  state.measureStep = 0;
  btnMeasure.classList.remove('active-highlight');
  measureTip.style.display = 'none';
  measureGroup.clear();
}

btnMeasure.addEventListener('click', () => {
  if (state.measureActive) {
    stopMeasure();
  } else {
    startMeasure();
  }
});
btnCancelMeasure.addEventListener('click', stopMeasure);

// 点击视口拾取测量点
container.addEventListener('pointerdown', (e) => {
  if (!state.measureActive || e.button !== 0) return;

  const rect = renderer.domElement.getBoundingClientRect();
  mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera(mouse, camera);
  const meshes = state.modelParts.map(p => p.mesh);
  const intersects = raycaster.intersectObjects(meshes, true);

  if (intersects.length > 0) {
    const hitPoint = intersects[0].point;

    // 绘制测距标记小球
    const markerGeom = new THREE.SphereGeometry(Math.max(state.modelSize.diagonal * 0.012, 1), 16, 16);
    const markerMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const marker = new THREE.Mesh(markerGeom, markerMat);
    marker.position.copy(hitPoint);
    measureGroup.add(marker);

    if (state.measureStep === 1) {
      state.measureP1 = hitPoint.clone();
      state.measureStep = 2;
      measureTipText.textContent = '请在模型表面点击第 2 个点';
    } else if (state.measureStep === 2) {
      state.measureP2 = hitPoint.clone();
      
      // 绘制两点连线
      const lineGeom = new THREE.BufferGeometry().setFromPoints([state.measureP1, state.measureP2]);
      const lineMat = new THREE.LineDashedMaterial({
        color: 0xef4444,
        dashSize: 2,
        gapSize: 1,
        linewidth: 2
      });
      const line = new THREE.Line(lineGeom, lineMat);
      line.computeLineDistances();
      measureGroup.add(line);

      // 计算真实距离
      const dist = state.measureP1.distanceTo(state.measureP2);
      const dx = Math.abs(state.measureP1.x - state.measureP2.x);
      const dy = Math.abs(state.measureP1.y - state.measureP2.y);
      const dz = Math.abs(state.measureP1.z - state.measureP2.z);

      const scale = state.unitScale;
      const u = state.unit;

      // 更新测距结果
      cardMeasureResult.style.display = 'block';
      document.getElementById('measure-dist-val').textContent = (dist * scale).toFixed(2);
      document.getElementById('measure-dist-unit').textContent = u;
      document.getElementById('measure-dx').textContent = `${(dx * scale).toFixed(2)} ${u}`;
      document.getElementById('measure-dy').textContent = `${(dy * scale).toFixed(2)} ${u}`;
      document.getElementById('measure-dz').textContent = `${(dz * scale).toFixed(2)} ${u}`;

      measureTipText.textContent = `测量完成！空间距离: ${(dist * scale).toFixed(2)} ${u}`;
      state.measureStep = 3;
      switchSidebarTab('tab-specs');
    } else {
      // 重新开始测量
      startMeasure();
    }
  }
});

// === 构件树 (Part Tree) 渲染 ===
const partTreeList = document.getElementById('part-tree-list');
const partSearch = document.getElementById('part-search');

function renderPartTree() {
  partTreeList.innerHTML = '';
  if (state.modelParts.length === 0) {
    partTreeList.innerHTML = '<div class="empty-list-tip">暂无加载的构件</div>';
    return;
  }

  state.modelParts.forEach((part) => {
    const item = document.createElement('div');
    item.className = 'part-tree-item';
    item.dataset.partId = part.id;

    // 颜色块
    const colorHex = '#' + (part.color.isColor ? part.color.getHexString() : (part.color || 0x3b82f6).toString(16).padStart(6, '0'));
    const colorIndicator = document.createElement('div');
    colorIndicator.className = 'part-color-indicator';
    colorIndicator.style.backgroundColor = colorHex;

    // 零件名
    const nameSpan = document.createElement('span');
    nameSpan.className = 'part-name';
    nameSpan.textContent = part.name;

    // 操作按钮 (显隐开关)
    const actions = document.createElement('div');
    actions.className = 'part-actions';

    const btnEye = document.createElement('button');
    btnEye.className = 'part-btn';
    btnEye.title = '显示/隐藏零件';
    btnEye.innerHTML = '👁️';
    btnEye.onclick = (e) => {
      e.stopPropagation();
      part.visible = !part.visible;
      part.mesh.visible = part.visible;
      btnEye.style.opacity = part.visible ? '1.0' : '0.3';
    };

    actions.appendChild(btnEye);
    item.appendChild(colorIndicator);
    item.appendChild(nameSpan);
    item.appendChild(actions);

    // 点击零件聚焦高亮
    item.onclick = () => {
      focusPart(part);
    };

    partTreeList.appendChild(item);
  });
}

function focusPart(part) {
  const partBox = new THREE.Box3().setFromObject(part.mesh);
  if (partBox.isEmpty()) return;

  const center = new THREE.Vector3();
  partBox.getCenter(center);
  const size = new THREE.Vector3();
  partBox.getSize(size);
  const maxDim = Math.max(size.x, size.y, size.z);

  controls.target.copy(center);
  camera.position.set(center.x + maxDim * 1.8, center.y + maxDim * 1.5, center.z + maxDim * 1.8);
  controls.update();
}

// 零件搜索过滤
partSearch.addEventListener('input', (e) => {
  const query = e.target.value.toLowerCase().trim();
  document.querySelectorAll('.part-tree-item').forEach(item => {
    const name = item.querySelector('.part-name').textContent.toLowerCase();
    item.style.display = name.includes(query) ? 'flex' : 'none';
  });
});

document.getElementById('btn-show-all-parts').addEventListener('click', () => {
  state.modelParts.forEach(p => {
    p.visible = true;
    p.mesh.visible = true;
  });
  renderPartTree();
});

document.getElementById('btn-hide-all-parts').addEventListener('click', () => {
  state.modelParts.forEach(p => {
    p.visible = false;
    p.mesh.visible = false;
  });
  renderPartTree();
});

// === 视角复位与标准视角 ===
function fitCameraToModel() {
  if (!state.boundingBox) return;

  const center = new THREE.Vector3(0, 0, 0);
  const size = state.modelSize;
  const maxDim = Math.max(size.x, size.y, size.z, 10);

  const fov = camera.fov * (Math.PI / 180);
  let cameraDistance = Math.abs(maxDim / Math.sin(fov / 2)) * 0.9;

  camera.position.set(cameraDistance * 0.8, cameraDistance * 0.6, cameraDistance * 0.8);
  controls.target.set(0, 0, 0);
  camera.lookAt(0, 0, 0);
  controls.update();
}

document.getElementById('btn-fit-view').addEventListener('click', fitCameraToModel);

function setPresetView(viewName) {
  if (!state.boundingBox) return;
  const d = Math.max(state.modelSize.diagonal, 50) * 1.2;

  switch (viewName) {
    case 'isometric':
      camera.position.set(d * 0.7, d * 0.7, d * 0.7);
      break;
    case 'front':
      camera.position.set(0, 0, d);
      break;
    case 'top':
      camera.position.set(0, d, 0.001);
      break;
    case 'right':
      camera.position.set(d, 0, 0);
      break;
    case 'left':
      camera.position.set(-d, 0, 0);
      break;
    case 'back':
      camera.position.set(0, 0, -d);
      break;
  }
  controls.target.set(0, 0, 0);
  camera.lookAt(0, 0, 0);
  controls.update();
}

document.querySelectorAll('.dropdown-item[data-view]').forEach(item => {
  item.addEventListener('click', (e) => {
    e.stopPropagation();
    setPresetView(item.dataset.view);
    item.closest('.tool-dropdown-container')?.classList.remove('open');
  });
});

// === 一键横置/立置切换 (解决 CAD Z轴与 WebGL Y轴朝向问题) ===
let isZUp = false;
const btnToggleZUp = document.getElementById('btn-toggle-zup');
if (btnToggleZUp) {
  btnToggleZUp.addEventListener('click', () => {
    if (!state.currentModel) return;
    isZUp = !isZUp;
    // 旋转 90 度，切换横着看与立着看
    state.currentModel.rotation.x = isZUp ? -Math.PI / 2 : 0;
    processModelGeometry(state.currentModel);
    fitCameraToModel();
    btnToggleZUp.classList.toggle('active-highlight', isZUp);
  });
}

// === ViewCube 视角小方块联动 ===
const viewcube = document.getElementById('viewcube');

function updateViewCube() {
  // 获取相机的欧拉角
  const rotX = -camera.rotation.x * (180 / Math.PI);
  const rotY = camera.rotation.y * (180 / Math.PI);
  const rotZ = camera.rotation.z * (180 / Math.PI);
  viewcube.style.transform = `rotateX(${rotX}deg) rotateY(${rotY}deg) rotateZ(${rotZ}deg)`;
}

document.querySelectorAll('.cube-face').forEach(face => {
  face.addEventListener('click', () => {
    setPresetView(face.dataset.view);
  });
});

// === 背景颜色模式 ===
document.getElementById('bg-select').addEventListener('change', (e) => {
  const mode = e.target.value;
  if (mode === 'light') {
    scene.background = new THREE.Color(0xf8fafc);
  } else if (mode === 'studio') {
    scene.background = new THREE.Color(0xe2e8f0);
  } else if (mode === 'blueprint') {
    scene.background = new THREE.Color(0x1e3a8a);
  } else if (mode === 'dark') {
    scene.background = new THREE.Color(0x0f172a);
  }
});

// 辅助开关
document.getElementById('check-grid').addEventListener('change', (e) => {
  gridHelper.visible = e.target.checked;
});

document.getElementById('check-axes').addEventListener('change', (e) => {
  axesHelper.visible = e.target.checked;
});

document.getElementById('check-auto-rotate').addEventListener('change', (e) => {
  controls.autoRotate = e.target.checked;
  controls.autoRotateSpeed = 2.0;
});

// === 选项卡切换 ===
function switchSidebarTab(tabId) {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabId);
  });
  document.querySelectorAll('.tab-pane').forEach(pane => {
    pane.classList.toggle('active', pane.id === tabId);
  });
}

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    switchSidebarTab(btn.dataset.tab);
  });
});

// 展开/收起右侧栏
document.getElementById('btn-toggle-sidebar').addEventListener('click', () => {
  sidebar.classList.toggle('collapsed');
  setTimeout(() => onWindowResize(), 220);
});

// === 打开文件触发 (Native Dialog + File Input) ===
async function triggerOpenFile() {
  if (window.electronAPI && window.electronAPI.openFile) {
    try {
      const files = await window.electronAPI.openFile();
      if (files) {
        if (Array.isArray(files)) {
          for (const f of files) {
            await addFileToProject(f.fileName, f.buffer, f.filePath);
          }
        } else if (files.buffer) {
          await addFileToProject(files.fileName, files.buffer, files.filePath);
        }
      }
    } catch (err) {
      console.error('Electron open file error:', err);
      fileInput.click();
    }
  } else {
    fileInput.click();
  }
}

document.getElementById('btn-open-file').addEventListener('click', triggerOpenFile);
document.getElementById('btn-empty-open').addEventListener('click', triggerOpenFile);
if (btnAddFileTab) {
  btnAddFileTab.addEventListener('click', triggerOpenFile);
}

fileInput.addEventListener('change', async (e) => {
  const files = e.target.files;
  if (!files || files.length === 0) return;
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const buffer = await file.arrayBuffer();
    await addFileToProject(file.name, buffer, file.path || '');
  }
  fileInput.value = '';
});

// === 拖拽文件进入视口打开 ===
window.addEventListener('dragenter', (e) => {
  e.preventDefault();
  e.stopPropagation();
});

window.addEventListener('dragover', (e) => {
  e.preventDefault();
  e.stopPropagation();
  emptyCard.classList.add('drag-over');
});

window.addEventListener('dragleave', (e) => {
  e.preventDefault();
  e.stopPropagation();
  if (e.clientX <= 0 || e.clientY <= 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight) {
    emptyCard.classList.remove('drag-over');
  }
});

window.addEventListener('drop', async (e) => {
  e.preventDefault();
  e.stopPropagation();
  emptyCard.classList.remove('drag-over');

  if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
    const files = e.dataTransfer.files;
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const filePath = file.path;
      
      // 如果在 Electron 环境中，优先使用原生文件路径读取（极速且稳定）
      if (window.electronAPI && window.electronAPI.readFile && filePath) {
        try {
          const fileData = await window.electronAPI.readFile(filePath);
          if (fileData && fileData.buffer) {
            await addFileToProject(fileData.fileName, fileData.buffer, fileData.filePath);
            continue;
          }
        } catch (err) {
          console.warn('Native readFile failed, fallback to FileReader:', err);
        }
      }

      const buffer = await file.arrayBuffer();
      await addFileToProject(file.name, buffer, filePath || '');
    }
  }
});

// Electron 关联打开或命令行传递路径
if (window.electronAPI && window.electronAPI.onOpenFileFromPath) {
  window.electronAPI.onOpenFileFromPath(async (filePath) => {
    try {
      const fileData = await window.electronAPI.readFile(filePath);
      if (fileData && fileData.buffer) {
        await addFileToProject(fileData.fileName, fileData.buffer, fileData.filePath);
      }
    } catch (err) {
      console.error('Failed to open file from path:', err);
    }
  });
}

// === 高清截图保存 ===
document.getElementById('btn-screenshot').addEventListener('click', async () => {
  // 临时隐藏多余辅助覆盖层以获得干净图纸
  renderer.render(scene, camera);
  const dataUrl = renderer.domElement.toDataURL('image/png');

  if (window.electronAPI && window.electronAPI.saveScreenshot) {
    const saved = await window.electronAPI.saveScreenshot(dataUrl);
    if (saved) alert('截图已成功保存！');
  } else {
    // 浏览器模式下自动触发下载
    const link = document.createElement('a');
    link.download = `StepView3D_${Date.now()}.png`;
    link.href = dataUrl;
    link.click();
  }
});

// === 帮助弹窗 ===
const helpModal = document.getElementById('help-modal');
document.getElementById('btn-help').addEventListener('click', () => {
  helpModal.style.display = 'flex';
});
document.getElementById('btn-close-help').addEventListener('click', () => {
  helpModal.style.display = 'none';
});
document.getElementById('btn-got-it').addEventListener('click', () => {
  helpModal.style.display = 'none';
});

// === 加载指示器 ===
function showLoading(title, detail) {
  loadingTitle.textContent = title;
  loadingDetail.textContent = detail;
  loadingOverlay.style.display = 'flex';
  progressBarFill.style.width = '30%';
}

function updateLoadingDetail(detail) {
  loadingDetail.textContent = detail;
  progressBarFill.style.width = '75%';
}

function hideLoading() {
  progressBarFill.style.width = '100%';
  setTimeout(() => {
    loadingOverlay.style.display = 'none';
  }, 200);
}

// === 清空模型 ===
function clearCurrentModel() {
  if (state.currentModel) {
    scene.remove(state.currentModel);
    state.currentModel.traverse((child) => {
      if (child.isMesh) {
        child.geometry.dispose();
        if (Array.isArray(child.material)) {
          child.material.forEach(m => m.dispose());
        } else {
          child.material.dispose();
        }
      }
    });
    state.currentModel = null;
  }
  dimensionsGroup.clear();
  measureGroup.clear();
  state.modelParts = [];
  dimTagX.style.display = 'none';
  dimTagY.style.display = 'none';
  dimTagZ.style.display = 'none';
}

// === 窗口尺寸自适应 ===
function onWindowResize() {
  const w = container.clientWidth;
  const h = container.clientHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}
window.addEventListener('resize', onWindowResize);

// === 主渲染动画循环 ===
function animate() {
  requestAnimationFrame(animate);

  controls.update();

  // 更新 3D 尺寸标签在屏幕上的二维投影位置
  updateDimensionTagsPosition();

  // 更新右上角 ViewCube 方块旋转
  updateViewCube();

  renderer.render(scene, camera);
}
animate();
