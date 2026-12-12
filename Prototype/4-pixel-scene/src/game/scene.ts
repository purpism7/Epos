// 무대·그리기 묶음 만들기(무쌍·아레나 공통 — 2026-11-02 화면 1단계에서 main.ts 에서 떼어 냄, 만드는 차례·값은 옛 main.ts 그대로):
// 렌더러·장면(three.js) → 빌보드·그림자·바닥 표시 → 입력 → 화면 겹 표시(DOM: 머리 막대·피해 숫자) → 표현 동기화(Presenter) + 깃발·띠·무기·화살·파이어볼·보호막·경고 원 → 소리.
// 장면에 넣는 차례가 반투명 그리기 차례라 옛 차례를 지킨다. #ui 아래 DOM 은 여기서 겹 표시(Overlays) 하나만 — HUD 등은 각 화면이 그 뒤에 붙인다(옛 DOM 차례 그대로).
import { Presenter, type ViewSettings } from './present.ts';
import { createInput } from './input.ts';
import { createStage, type Stage } from '../view/stage.ts';
import { Billboards, makeShapeAtlas, makePortrait, SHAPES } from '../view/billboards.ts';
import { Bands, Cones, Dots, Flags, GroundMarks, Links, Shadows, Warnings } from '../view/ground.ts';
import { Fireballs } from '../view/fireballs.ts';
import { Shields } from '../view/shields.ts';
import { Arrows, ArrowShadows } from '../view/arrows.ts';
import { Weapons } from '../view/weapons.ts';
import { Sound } from '../view/sound.ts';
import { Overlays } from '../ui/overlays.ts';

export type SceneKit = {
  stage: Stage; units: Billboards; shadows: Shadows; marks: GroundMarks; input: ReturnType<typeof createInput>; overlays: Overlays; presenter: Presenter;
  arrows: Arrows; fireballs: Fireballs; shields: Shields; arrowShadows: ArrowShadows; sound: Sound;
  /** 전장 그림(아틀라스 칸)을 잘라 색을 입힌 초상(data URL) — 같은 것은 한 번만 만든다. */
  portrait(shape: string, color: string): string;
};

/** field = 바닥 크기(규칙의 battle.halfW·halfD) · test = 자동 시험(크롬을 «자동 재생 허용»으로 띄워 소리 횟수까지 센다). */
export function createScene(viewHost: HTMLElement, uiHost: HTMLElement, field: { halfW: number; halfD: number }, view: ViewSettings, test: boolean): SceneKit {
  const stage = createStage(viewHost, field, view.maxPixelRatio);
  const capacity = 4096;
  const atlas = makeShapeAtlas(), units = new Billboards(capacity, atlas); stage.scene.add(units.mesh);
  const shadows = new Shadows(capacity); stage.scene.add(shadows.mesh);
  const marks = new GroundMarks(stage.scene);
  const input = createInput(stage.renderer.domElement);
  // 명령 피해 숫자(전법·필살기)가 한 틱에 여럿 뜨므로 풀 40 → 64
  const overlays = new Overlays(uiHost, 64);
  const cache = new Map<string, string>();
  const portrait = (shape: string, color: string): string => {
    const k = `${shape}|${color}`; let p = cache.get(k);
    if (!p) { p = makePortrait(atlas.image as HTMLCanvasElement, SHAPES[shape as keyof typeof SHAPES] ?? SHAPES.knight, color); cache.set(k, p); }
    return p;
  };
  const presenter = new Presenter(stage, units, shadows, marks, null, overlays, view);
  // 명령 목적지·통솔 깃발 · R 모드 연결 띠 · 강공격 예고 부채꼴 · 선 판정 예고 띠(Round 13) · 기사 검·방패 · 이동 미리보기 발자국 · 선택 병사 발밑 고리 · 우회 예상 경로 점(Round 21 B)
  presenter.flags = new Flags(stage.scene);
  presenter.links = new Links(stage.scene);
  presenter.cones = new Cones(stage.scene);
  presenter.bands = new Bands(stage.scene);
  presenter.weapons = new Weapons(stage.scene);
  presenter.ghosts = new Dots(stage.scene, 128, 0xffd34d, false, 0.55);
  presenter.selRings = new Dots(stage.scene, 256, 0xffd34d, true, 0.9);
  presenter.flankDots = new Dots(stage.scene, 64, 0xff8a3a, false, 0.75);
  const arrows = new Arrows(400, 100); stage.scene.add(arrows.mesh); presenter.arrows = arrows;
  // 소서리스 파이어볼(Round 26) · 보호막 구(Round 10) · 파이어볼 착탄 경고 원 · 나는 화살 땅 그림자(제제 피드백 5)
  const fireballs = new Fireballs(64); stage.scene.add(fireballs.mesh); presenter.fireballs = fireballs;
  const shields = new Shields(320); stage.scene.add(shields.mesh); presenter.shields = shields;
  presenter.warnings = new Warnings(stage.scene);
  const arrowShadows = new ArrowShadows(400); stage.scene.add(arrowShadows.mesh); presenter.arrowShadows = arrowShadows;
  const sound = new Sound(); presenter.sound = sound; sound.setVolume(view.volume, view.muted);
  const unlockAudio = () => sound.unlock(); window.addEventListener('pointerdown', unlockAudio); window.addEventListener('keydown', unlockAudio);
  if (test) sound.unlock();
  return { stage, units, shadows, marks, input, overlays, presenter, arrows, fireballs, shields, arrowShadows, sound, portrait };
}
