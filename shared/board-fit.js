// 위에서 내려다보는 판 게임 공용: 판이 남는 화면에 꽉 차도록 카메라를 맞추고, 화면 좌표를 판 위 위치로 바꿈
// (프리셀·스도쿠). TableStage의 onResize에서 fitBoard를 부르면 됨.
import { THREE } from './table3d.js';

/**
 * 가로 w, 세로 d인 판이 여백(margin) 안쪽에 꽉 차도록 stage.camBase / camTarget을 정함
 * tilt: 기울기(라디안, 0이면 똑바로 아래로), align: 위아래로 남는 자리 나누기 (0 판을 위로, 0.5 가운데, 1 아래로)
 */
export function fitBoard(stage, { w, d, tilt, margin: m, align = 0.5 }) {
  const sw = stage.container.clientWidth || innerWidth;
  const sh = stage.container.clientHeight || innerHeight;
  const aw = Math.max(80, sw - m.left - m.right);
  const ah = Math.max(80, sh - m.top - m.bottom);
  const cam = stage.camera;
  const keep = cam.position.clone();
  const keepQ = cam.quaternion.clone();
  const target = new THREE.Vector3(0, 0, 0);
  const v = new THREE.Vector3();
  let dist = 16;
  for (let k = 0; k < 40; k++) {
    cam.position.set(target.x, Math.cos(tilt) * dist, target.z + Math.sin(tilt) * dist);
    cam.lookAt(target);
    cam.updateMatrixWorld();
    let x0 = 1e9;
    let x1 = -1e9;
    let y0 = 1e9;
    let y1 = -1e9;
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        v.set((sx * w) / 2, 0, (sz * d) / 2).project(cam);
        const px = (v.x * 0.5 + 0.5) * sw;
        const py = (-v.y * 0.5 + 0.5) * sh;
        x0 = Math.min(x0, px);
        x1 = Math.max(x1, px);
        y0 = Math.min(y0, py);
        y1 = Math.max(y1, py);
      }
    target.x += (((x0 + x1) / 2 - (m.left + aw / 2)) * w) / (x1 - x0);
    target.z += ((y0 - m.top - (ah - (y1 - y0)) * align) * d) / (y1 - y0);
    dist *= Math.max((x1 - x0) / aw, (y1 - y0) / ah);
  }
  stage.camBase = new THREE.Vector3(target.x, Math.cos(tilt) * dist, target.z + Math.sin(tilt) * dist);
  stage.camTarget = target;
  cam.position.copy(keep);
  cam.quaternion.copy(keepQ);
}

/** 카메라를 천천히 옮기지 않고 바로 제자리에 */
export function snapCamera(stage) {
  stage.camera.position.copy(stage.camBase);
  stage.camera.lookAt(stage.camTarget);
  stage.camera.updateMatrixWorld();
}

/** 화면 좌표(포인터 이벤트) → 높이 y인 평면 위 위치 (없으면 null) */
export function groundPoint(stage, e, y = 0) {
  const r = stage.container.getBoundingClientRect();
  stage.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  stage.raycaster.setFromCamera(stage.pointer, stage.camera);
  return stage.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3());
}
