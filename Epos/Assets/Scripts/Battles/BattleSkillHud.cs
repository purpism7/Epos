using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

using Battles.Simulation;
using Commons;
using Epos.Portrait;
using Managers;

namespace Battles
{
    /// <summary>
    /// 우리 기사 초상화 옆의 스킬 칸 둘(🔵 확정 원리 3절 «스킬 아이콘 2 · 쿨타임 고리 · 준비되면 빛»): 위 = 액티브 · 아래(조금 크게) = 궁극기.
    /// 쿨이 차는 동안은 그림이 어둡고 둘레 고리가 시계 방향으로 찬다 · 쓸 수 있으면 그림이 밝아지고 고리가 희다 · 궁극기는 거기에 빛이 숨 쉰다 · 예고 중에는 칸이 커진다.
    /// 빛은 흰 푸른빛이다(금색은 화면에 한 곳 — 컷인의 섬광 · 호응 끈). 누르는 단추가 아니다(🔵 플레이어 수동 사용 없음).
    /// 표현 전용 — 시뮬을 읽기만 한다. 초상화 덧층이 없는 장면에서는 아무것도 하지 않고, 싸우는 동안에만 보인다. 크기 · 색 · 시간은 ⚑ 임시값.
    /// </summary>
    public sealed class BattleSkillHud : Entity
    {
        /// <summary>왼쪽 띠(초상화 + 이 칸들)의 너비 ÷ 화면 세로. 이 크기들은 화면 세로를 따라간다 — 좁은 화면일수록 가로를 더 많이 덮는다.</summary>
        public const float SideStripPerHeight = 0.215f;

        // ── ⚑ 임시값(초상화 덧층의 화면 단위 — 세로 720 · 초상화 한 변 104) ──
        private const float SkillSize = 42f;
        private const float UltimateSize = 52f;
        private const float RingWidth = 5f;
        private const float ColumnOffsetX = 10f;         // 칸의 가운데가 초상화 오른쪽 끝에서 이만큼 바깥
        private const float SkillTop = 0f;
        private const float GlowScale = 1.7f;
        private const float GlowPulseHz = 0.9f;
        private const float GlowMinAlpha = 0.35f;
        private const float CastingScale = 1.2f;
        private const int GlowTextureSize = 64;

        private static readonly Color BaseColor = new Color(0.05f, 0.06f, 0.09f, 0.92f);
        private static readonly Color ChargingRingColor = new Color(0.78f, 0.86f, 0.96f, 1f);
        private static readonly Color ReadyRingColor = Color.white;
        private static readonly Color GlowColor = new Color(0.75f, 0.92f, 1f, 1f);
        private static readonly Color CoolingIconColor = new Color(0.42f, 0.42f, 0.47f, 1f);
        private static readonly Color DownIconColor = new Color(0.3f, 0.3f, 0.34f, 0.7f);

        private static readonly Vector2 TopRight = Vector2.one;
        private static readonly Vector2 Center = new Vector2(0.5f, 0.5f);

        private sealed class Slot
        {
            public RectTransform Root;
            public Image Glow;            // 액티브 칸에는 없다
            public Image Ring;
            public Image Icon;
            public SkillSlotKind Shown = SkillSlotKind.None;
        }

        private sealed class Panel
        {
            public int UnitId;
            public Slot Skill;
            public Slot Ultimate;
        }

        private readonly List<Panel> _panels = new List<Panel>(3);
        private IBattleManager _battleManager = null;
        private Sprite _discSprite = null;
        private Sprite _glowSprite = null;

        public void Initialize(IBattleManager battleManager)
        {
            _battleManager = battleManager;
        }

        public override void Deactivate()
        {
            for (int i = 0; i < _panels.Count; i++)
            {
                Hide(_panels[i].Skill);
                Hide(_panels[i].Ultimate);
            }

            base.Deactivate();
        }

        public override void ChainUpdate()
        {
            base.ChainUpdate();
            if (!IsActive || _battleManager == null)
                return;

            bool isFighting = _battleManager.Outcome == BattleOutcome.Ongoing;
            int now = _battleManager.CurrentTick;
            float glow = Mathf.Lerp(GlowMinAlpha, 1f, 0.5f + 0.5f * Mathf.Sin(Time.time * GlowPulseHz * Mathf.PI * 2f));
            for (int unitId = 0; _battleManager.TryGetUnit(unitId, out var unit); unitId++)
            {
                if (unit.Team != BattleTeam.Ally || !TryGetPanel(unitId, out var panel))
                    continue;

                Present(panel.Skill, isFighting ? SkillSlotState.OfSkill(unit, now) : default, glow);
                Present(panel.Ultimate, isFighting ? SkillSlotState.OfUltimate(unit, now) : default, glow);
            }
        }

        // 초상화 덧층은 전투보다 몇 프레임 늦게 칸을 만든다 — 생길 때까지 프레임마다 다시 찾는다.
        private bool TryGetPanel(int unitId, out Panel panel)
        {
            for (int i = 0; i < _panels.Count; i++)
            {
                panel = _panels[i];
                if (panel.UnitId == unitId)
                    return panel.Skill.Root != null;
            }

            panel = null;
            if (!_battleManager.TryGetCharacter(unitId, out var character) || !PortraitBattleHud.TryGetSlot(character, out var portrait))
                return false;

            var stats = character.BattleStats;
            float portraitSize = portrait.rect.width;
            panel = new Panel
            {
                UnitId = unitId,
                Skill = CreateSlot("Skill", portrait, SkillSize, SkillTop, stats?.SkillIcon, false),
                Ultimate = CreateSlot("Ultimate", portrait, UltimateSize, portraitSize - UltimateSize, stats?.UltimateIcon, true),
            };
            _panels.Add(panel);
            return true;
        }

        private static void Present(Slot slot, SkillSlotState state, float glow)
        {
            if (state.Kind == SkillSlotKind.None)
            {
                Hide(slot);
                return;
            }

            bool isLit = state.Kind == SkillSlotKind.Ready || state.Kind == SkillSlotKind.Casting;
            if (state.Kind != slot.Shown)
            {
                slot.Shown = state.Kind;
                slot.Root.gameObject.SetActive(true);
                slot.Root.localScale = Vector3.one * (state.Kind == SkillSlotKind.Casting ? CastingScale : 1f);
                slot.Ring.color = isLit ? ReadyRingColor : ChargingRingColor;
                slot.Icon.color = isLit ? Color.white : state.Kind == SkillSlotKind.Down ? DownIconColor : CoolingIconColor;
                if (slot.Glow != null)
                    slot.Glow.enabled = isLit;
            }

            slot.Ring.fillAmount = state.Charge;
            if (isLit && slot.Glow != null)
                slot.Glow.color = new Color(GlowColor.r, GlowColor.g, GlowColor.b, state.Kind == SkillSlotKind.Casting ? 1f : glow);
        }

        private static void Hide(Slot slot)
        {
            if (slot.Shown == SkillSlotKind.None)
                return;

            slot.Shown = SkillSlotKind.None;
            if (slot.Root != null)
                slot.Root.gameObject.SetActive(false);
        }

        // ── 만들기 ──

        // 아래에서 위로: 빛 → 어두운 바탕 → 차오르는 원 → 어두운 안쪽(이것이 덮어 고리만 남는다) → 그림.
        private Slot CreateSlot(string name, RectTransform portrait, float size, float top, Sprite icon, bool hasGlow)
        {
            if (_discSprite == null)
            {
                _discSprite = BattleDefenseVisuals.CreateCircleSprite("SkillSlotDisc", 0f);
                _glowSprite = CreateGlowSprite();
            }

            var root = new GameObject(name, typeof(RectTransform)).GetComponent<RectTransform>();
            root.SetParent(portrait, false);
            root.anchorMin = root.anchorMax = TopRight;
            root.pivot = Center;
            root.sizeDelta = new Vector2(size, size);
            root.anchoredPosition = new Vector2(ColumnOffsetX, -top - size * 0.5f);

            var slot = new Slot { Root = root };
            if (hasGlow)
                slot.Glow = CreateLayer("Glow", root, _glowSprite, GlowColor, size * GlowScale);

            CreateLayer("Base", root, _discSprite, BaseColor, size);
            slot.Ring = CreateLayer("Ring", root, _discSprite, ChargingRingColor, size);
            slot.Ring.type = Image.Type.Filled;
            slot.Ring.fillMethod = Image.FillMethod.Radial360;
            slot.Ring.fillOrigin = (int)Image.Origin360.Top;
            slot.Ring.fillClockwise = true;

            float innerSize = size - RingWidth * 2f;
            CreateLayer("Inner", root, _discSprite, BaseColor, innerSize);
            slot.Icon = CreateLayer("Icon", root, icon, CoolingIconColor, innerSize);
            slot.Icon.enabled = icon != null;

            root.gameObject.SetActive(false);
            return slot;
        }

        private static Image CreateLayer(string name, Transform parent, Sprite sprite, Color color, float size)
        {
            var image = BattleHudParts.CreateImage(name, parent, color, Center, Vector2.zero, new Vector2(size, size));
            image.sprite = sprite;
            return image;
        }

        // 가운데가 밝고 바깥으로 갈수록 부드럽게 사라지는 원.
        private static Sprite CreateGlowSprite()
        {
            const int size = GlowTextureSize;
            var texture = new Texture2D(size, size, TextureFormat.RGBA32, false) { name = "SkillSlotGlow", wrapMode = TextureWrapMode.Clamp };
            var pixels = new Color32[size * size];
            float half = size * 0.5f;
            for (int y = 0; y < size; y++)
            {
                for (int x = 0; x < size; x++)
                {
                    float distance = new Vector2(x + 0.5f - half, y + 0.5f - half).magnitude / half;
                    // 칸에 덮이는 안쪽은 꽉 차고, 드러나는 둘레에서 사라진다.
                    float fade = Mathf.Clamp01((1f - distance) / (1f - 1f / GlowScale));
                    pixels[y * size + x] = new Color32(255, 255, 255, (byte)Mathf.RoundToInt(fade * fade * 255f));
                }
            }

            texture.SetPixels32(pixels);
            texture.Apply(false, true);
            return Sprite.Create(texture, new Rect(0f, 0f, size, size), Center, size);
        }
    }
}
