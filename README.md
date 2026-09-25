# StepView 3D - 极速轻量 3D CAD 图纸查看器

<p align="center">
  <img src="icon.png" alt="StepView 3D Logo" width="96" height="96" style="border-radius: 16px;">
</p>

<p align="center">
  <strong>专为工业制造、机械设计与图纸审阅打造的现代化轻量级 3D CAD 查看器</strong><br>
  <em>秒级极速冷启 · 自动外形尺寸标注 · 多标签切换 · 高保真 OpenCASCADE B-Rep 内核 · 绿色便携</em>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Platform-Windows%2010%20%7C%2011%20(x64)-0078D6?style=flat-square&logo=windows" alt="Platform">
  <img src="https://img.shields.io/badge/Electron-44.4.3-47848F?style=flat-square&logo=electron" alt="Electron">
  <img src="https://img.shields.io/badge/Three.js-r174-000000?style=flat-square&logo=three.js" alt="Three.js">
  <img src="https://img.shields.io/badge/OpenCASCADE-WASM-005B94?style=flat-square" alt="OpenCASCADE">
  <img src="https://img.shields.io/badge/License-MIT-green.svg?style=flat-square" alt="License">
</p>

---

## 📖 项目简介 (Overview)

在工业制造、机械加工、外协采购及方案评审等场景中，经常需要打开 `.stp`、`.step` 等三维模型图纸。然而传统的工业级 CAD 软件（如 AutoCAD、SolidWorks、CATIA、NX）安装包往往高达数十 GB，不仅启动缓慢、耗尽系统资源，且在商务洽谈、车间现场或客户电脑上普遍缺乏运行环境。

**StepView 3D** 是一款专为**快速审阅图纸**打造的现代化桌面级 CAD 3D 查看器：
- ⚡ **秒级启动**：完全离线运行，免除复杂环境依赖，无需安装庞大的 CAD 软件。
- 📐 **自动外形尺寸**：打开模型即刻在 3D 空间中高精度标注长×宽×高。
- 💎 **高保真工业级内核**：集成 OpenCASCADE (OCCT) 工业级拓扑几何引擎，完美解析曲面曲率与边界特征线。
- 🎨 **清爽白蓝工业风**：现代化交互界面，支持装配体分解、截面剖切、精准点测距与多文件标签页无缝切换。

---

## ✨ 核心特性 (Key Features)

### 1. 📐 自动外形尺寸计算与 3D 空间标注
- **一键显示外形尺寸**：智能计算三维产品外形包围盒（Bounding Box），并在三维模型周围实时生成长 (X)、宽 (Y)、高 (Z) 辅助尺寸线、引线与空间标签。
- **随动投影**：3D 尺寸标签随视角旋转 360° 自适应投影，保证在任意观察角度下文字均清晰横向排版、绝不遮挡视线。
- **多单位切换**：支持 `mm` (毫米)、`cm` (厘米)、`m` (米)、`inch` (英寸) 实时无缝换算。
- **几何规格统计**：右侧规格面板实时显示对角线长度、包络盒体积、表面积、构件数量及三角形面片数。

### 2. 🗂️ 多图纸同时加载与标签页切换 (Multi-File Tabs)
- **多选批量打开**：打开文件对话框支持按住 `Ctrl` / `Shift` 一次性选择多张图纸。
- **批量拖拽**：直接将多个图纸拖入视口，自动批量加载并生成顶部标签栏。
- **秒级平滑切换**：点击标签即刻切换对应图纸，自动刷新当前图纸尺寸标注与零件构件树，并安全释放非激活显存。

### 3. 💎 工业级高保真 B-Rep 解析算法
- **0.001 级精细剖分**：彻底摒弃传统粗糙近似算法，采用 0.001 偏转比例的高精三角剖分，完美呈现圆柱、倒角（Fillet）与复杂自由曲面的光滑曲率，杜绝多边形棱角畸变。
- **B-Rep 拓扑分面色彩**：深度解析 STEP 原生 `brep_faces`，精准还原 CAD 设计的各分面材质色彩（如加工面、密封圈、标识色等）。
- **真正的 CAD 特征边界线**：精准提取 B-Rep 面拓扑交界曲线，平滑曲面内部纯净无网格杂线。
- **双面着色渲染**：支持 `DoubleSide` 双面渲染，彻底避免薄壁件、钣金件或法线反向面的“透明漏面”问题。

### 4. 🎨 专业 CAD 渲染模式
- **带边着色 (Edges + Shaded)**：工程审阅标准，实体表面叠加鲜明的黑色特征轮廓线。
- **纯实体着色 (Shaded)**：展现光滑连续的工业光影质感。
- **纯线框模式 (Wireframe)**：快速透析零件三角拓扑网格密度。
- **X 光透视 (X-Ray)**：半透明透视显示，便于窥探内部嵌合零件。

### 5. ✂️ 动态三轴剖切查看 (Cross Section)
- 支持沿 **X 轴 / Y 轴 / Z 轴** 的深度滑块连续剖切。
- 支持【反向剖视】与带阴影截面裁切，快速检查内部管腔、壁厚与配合间隙。

### 6. 💥 装配体爆炸图分解 (Exploded View)
- 针对包含多构件的 STEP 装配体，提供 0% ~ 100% 连续动态爆炸滑块。
- 各零件沿其重心空间向量均匀向外展开，便于逐一核验装配关系与零件数量。

### 7. 📏 表面精准点测距
- 工具栏点击【点测距】，在模型表面任意两点吸附点击。
- 自动绘制空间三维虚线连线，精确计算两点间的**三维直线空间距离**以及 **ΔX、ΔY、ΔZ 三轴分量**。

### 8. 🌲 零件构件树与独立控制
- 在右侧【零件清单】中实时列出装配体内全部零件名称。
- 支持单个零件**显隐开关**、**双击居中聚焦**、以及零件名称实时搜索过滤。

### 9. 🧭 3D 视角导航立方体 (ViewCube)
- 视口右上角配备 3D 交互立方体，支持前视、后视、左视、右视、顶视、底视及等轴测视图快速复位。
- 提供【一键横置 / 立置】切换，解决 CAD 工程 Z 轴与 WebGL 视口 Y 轴朝向差异。

### 10. 📸 高清图纸截图导出
- 一键捕获当前 3D 视口（包含尺寸标注与渲染效果），导出为高清透明/高对比度 PNG 图片。

---

## 🎯 支持的文件格式 (Supported Formats)

| 格式扩展名 | 格式全称 | 核心技术标准 | 适用说明 |
| :--- | :--- | :--- | :--- |
| **`.stp` / `.step`** | STEP (Standard for the Exchange of Product model data) | ISO 10303 (AP203 / AP214 / AP242) | 工业制造最通用的 3D 实体与曲面标准 |
| **`.stl`** | Standard Triangle Language | 立体光刻网格 (ASCII / Binary) | 3D 打印与快速成型常用格式 |
| **`.obj`** | Wavefront 3D Object | 经典多边形几何模型 | 工业外观设计与通用 3D 渲染模型 |

---

## 🎮 鼠标与视角操作指南 (Controls)

| 操作方式 | 功能描述 |
| :--- | :--- |
| **鼠标左键拖拽** | 360° 空间轨道自由旋转视角 |
| **鼠标右键拖拽 / Shift + 左键** | 平移视角 (Pan) |
| **鼠标滚轮** | 缩放视角 (Zoom) |
| **双击模型构件** | 快速将摄像机焦点聚焦至该零件 |
| **拖拽文件进窗口** | 直接将 `.stp` / `.step` 等文件拖入软件立即打开 |

---

## 🏗️ 架构与技术栈 (Architecture)

```
┌────────────────────────────────────────────────────────┐
│                   StepView 3D Desktop                  │
├────────────────────────────────────────────────────────┤
│  Presentation Layer: HTML5 / CSS3 / ES6 (Modern UI)    │
├───────────────────────────────┬────────────────────────┤
│       Three.js (r174)         │  OpenCASCADE (OCCT)    │
│  - WebGL Rendering Engine     │  - WebAssembly (WASM)  │
│  - Bounding Box & Dimension   │  - STEP B-Rep Parser   │
│  - Orbit Controls & Shaders   │  - Accurate Meshing    │
├───────────────────────────────┴────────────────────────┤
│           Electron 44 Runtime / Preload IPC            │
└────────────────────────────────────────────────────────┘
```

- **桌面环境**：[Electron](https://www.electronjs.org/) (Chromium + Node.js 运行时)
- **3D 图形渲染**：[Three.js](https://threejs.org/)
- **CAD 拓扑几何解析**：[occt-import-js](https://github.com/kovacsv/occt-import-js)（OpenCASCADE 官方算法编译至 WebAssembly）
- **打包工具**：[esbuild](https://esbuild.github.io/) + [electron-builder](https://www.electron.build/)

---

## 🚀 编译与本地开发 (Development)

### 1. 环境准备
- [Node.js](https://nodejs.org/) (推荐 v18.0 或更高版本)
- [Git](https://git-scm.com/)

### 2. 克隆项目与安装依赖
```bash
# 克隆代码仓库
git clone https://github.com/xinggggzz/StepView3D.git
cd StepView3D

# 安装依赖项
npm install
```

### 3. 本地启动开发模式
```bash
# 启动 Electron 桌面客户端
npm start
```

### 4. 生产构建打包 (Windows)
```bash
# 使用 esbuild 快速打包前端代码
npx esbuild app.js --bundle --outfile=bundle.js --format=iife --platform=browser

# 生成 Windows NSIS 安装包 (.exe)
npm run dist
```
构建产物将保存在 `installer/` 目录下（如 `StepView3D_3D图纸查看器_安装包.exe`）。

---

## 📦 软件发布与交付 (Releases)

- **安装包版（推荐）**：单文件安装程序（`StepView3D_安装包.exe`），带安装向导并自动创建桌面快捷方式。
- **便携绿色版**：解压即用压缩包（`.zip`），无需管理员权限，适合存放于 U 盘随身携带。

您可以从本仓库的 [Releases](https://github.com/xinggggzz/StepView3D/releases) 页面下载最新预编译成品。

---

## 🤝 参与贡献 (Contributing)

欢迎提交 Issue 和 Pull Request 来改进 StepView 3D：
1. Fork 本仓库；
2. 新建功能分支 (`git checkout -b feature/AmazingFeature`)；
3. 提交修改 (`git commit -m 'Add some AmazingFeature'`)；
4. 推送分支 (`git push origin feature/AmazingFeature`)；
5. 提交 Pull Request。

---

## 📄 开源许可证 (License)

本项目基于 [MIT 许可证](LICENSE) 开源发布。可自由用于个人学习、商业项目及二次开发。
