// 3D 물고기 보기(three.js): 블렌더에서 만든 GLB(뼈대 + Swim_Loop)를 돌려 보며 확인해요.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export class FishViewer {
  constructor(el) {
    this.el = el;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.append(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.05, 100);
    this.scene.add(new THREE.HemisphereLight(0xdff3ff, 0x0b2a40, 1.9));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(2, 4, 3);
    this.scene.add(sun);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 1.2;
    this.loader = new GLTFLoader();
    this.clock = new THREE.Clock();
    this.mixer = null;
    this.model = null;
    this.info = null;
    new ResizeObserver(() => this.resize()).observe(el);
    this.resize();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  resize() {
    const w = this.el.clientWidth || 600, h = this.el.clientHeight || 360;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  frame(dt = this.clock.getDelta()) {
    if (this.mixer) this.mixer.update(dt);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  /** GLB 를 불러 가운데에 놓고 헤엄 동작을 틀어요. 돌려주는 값: { triangles, bones, clips } */
  async show(url) {
    const gltf = await this.loader.loadAsync(url);
    if (this.model) this.scene.remove(this.model);
    this.model = gltf.scene;
    this.scene.add(this.model);
    const box = new THREE.Box3().setFromObject(this.model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const r = Math.max(size.x, size.y, size.z) || 1;
    this.controls.target.copy(center);
    // 긴 축을 옆에서 보도록: 길이가 Z 면 +X 쪽에서, 아니면 +Z 쪽에서
    const side = size.z >= size.x ? new THREE.Vector3(1, 0.18, 0.25) : new THREE.Vector3(0.25, 0.18, 1);
    this.camera.position.copy(center).add(side.normalize().multiplyScalar(r * 2.1));
    this.camera.near = r / 50;
    this.camera.far = r * 50;
    this.camera.updateProjectionMatrix();
    let triangles = 0, bones = 0;
    this.model.traverse((o) => {
      if (o.isMesh) { triangles += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; o.frustumCulled = false; }
      if (o.isBone) bones++;
    });
    this.mixer = new THREE.AnimationMixer(this.model);
    const clip = gltf.animations.find((a) => /swim/i.test(a.name)) || gltf.animations[0];
    if (clip) this.mixer.clipAction(clip).play();
    this.info = { triangles: Math.round(triangles), bones, clips: gltf.animations.map((a) => a.name) };
    return this.info;
  }
}
