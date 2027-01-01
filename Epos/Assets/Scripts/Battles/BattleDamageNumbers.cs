using System.Collections.Generic;
using TMPro;
using UnityEngine;

using Battles.Simulation;
using Characters;
using Commons;
using Managers;

namespace Battles
{
    /// <summary>
    /// 피해 숫자(표현 전용) — 기본 공격이 맞으면(Hit 이벤트) 맞은 자리 위에 깎인 HP 를 잠깐 띄운다. 시뮬은 모른다.
    /// - 타격감 7(히트 스톱 · 하얀 번쩍임 · 넉백 …)은 🔵 «궁극기 · 연계기 적중에만»이라 여기에 넣지 않는다 — 숫자는 «누가 누구를 쳤나»를 읽히게 하는 정보다.
    ///   궁극기 · 연계기의 숫자는 BattleHitFeel 이 적중을 가른 뒤 ShowStrongHit 로 띄운다(크게 · 연계는 하늘색 · 충격보다 조금 늦게).
    /// - 아군이 맞으면 붉은 숫자, 적이 맞으면 흰 숫자(⚑). 같은 틱에 먼저 0 이 되어 깎인 것이 없으면(값 0) 띄우지 않는다.
    /// - 글자 오브젝트는 처음에 미리 만들어 돌려 쓴다(전투 중 새로 만들지 않음 — 결정론 규약 3-2). 모자라면 하나씩 늘린다.
    /// - 강공격의 결과는 숫자 위에 짧은 글자로 띄운다: 막음(Guarded) · 받아침(Parried) · 피함(Evaded)(⚑ — 엉킨 자리의 겹침을 늘리지 않게 셋만).
    ///   궁극기 예고에서 비켜서서 맞지 않은 유닛(UltDodged)에게도 «피함»을 띄운다(아무도 못 맞힌 궁극기가 왜 빗나갔는지 읽히게).
    ///   글자는 떠오르지 않고 숫자가 떠오르는 띠 위에 머문다(앞서 뜬 숫자가 올라와 글자를 덮지 않게).
    /// - 숫자 · 글자 모두 굵은 획 · 얇은 테두리를 쓴다(테두리가 두꺼우면 작은 화면에서 채움 색이 묻혀 우리 편 · 적의 숫자가 갈리지 않는다).
    /// - 떠 있는 숫자 · 스킬 이름 · 결과 글자는 서로 비켜서 뜬다: 숫자는 옆으로 먼저, 그래도 겹치면 위로 · 이름과 글자는 누구 것인지 보이게 위로만.
    /// </summary>
    public sealed class BattleDamageNumbers : Entity
    {
        // ── ⚑ 임시값 ──
        private const int InitialPoolSize = 16;
        private const float LifeSec = 0.7f;
        private const float AboveHeadGap = 1.1f;     // 맞은 캐릭터 그림의 위 끝에서 이만큼 위(HP 바에 걸치지 않게)에서 떠오른다
        private const float FallbackHeight = 2.2f;   // 그림 높이를 못 읽으면 발(시뮬 자리)에서 이만큼 위
        private const float RiseDistance = 0.8f;
        private const float NumberWidth = 2f;        // 떠 있는 숫자와 가로로 이보다 가깝고(두 자리 숫자 폭 ≈ 1.2 + 틈 — 1.2 는 붙어 «3013» 으로 읽혔다)
        private const float NumberHeight = 0.8f;     // 세로로 이보다 가까우면 겹친 것 — 옆(오른쪽 · 왼쪽)으로, 그래도 겹치면 위로 비킨다 ⚑
        private const int MaxLifts = 8;              // 겹친 글자 위로 올리는 횟수(까지) — 글자마다 한 번이면 비키므로 엉킨 자리에 뜬 글자 수만큼
        private const float LiftGap = 0.02f;         // 올릴 때 더 띄우는 틈 — 경계에 딱 맞추면 소수점 끝자리 때문에 다시 겹친 것으로 세어 같은 자리에서 횟수를 다 쓴다
        private const float FontSize = 9f;
        private const float OutlineWidth = 0.2f;     // ⚑ 숫자는 0.35 였는데 획이 묻혀 거의 검게 보였다
        private const int SortingOrder = 32010;      // HP 바(32000 · 32001)보다 위
        private const string SortingLayerName = "Character";

        private static readonly Color EnemyHitColor = new Color(1f, 1f, 1f, 1f);
        private static readonly Color AllyHitColor = new Color(1f, 0.55f, 0.5f, 1f);
        private static readonly Color ComboHitColor = new Color(0.6f, 0.9f, 1f, 1f);     // 연계(호응)로 맞은 숫자(확정 원리 5절 «연계는 다른 색»)
        private static readonly Color GuardedColor = new Color(0.45f, 0.85f, 1f, 1f);
        private static readonly Color ParriedColor = new Color(1f, 0.85f, 0.3f, 1f);
        private static readonly Color EvadedColor = new Color(0.85f, 1f, 0.85f, 1f);
        private static readonly Color UltBrokenColor = new Color(0.75f, 0.95f, 1f, 1f);  // 궁극기 끊김(금색은 쓰지 않는다)
        private static readonly Color SkillNameColor = new Color(0.95f, 0.97f, 1f, 1f);  // 액티브 스킬 이름(⚑ 흰색 — 금색은 화면에 한 곳: 궁극기 컷인의 섬광 · 호응 끈)

        private const float WordAboveNumber = 1.1f;  // 결과 글자는 피해 숫자가 다 떠오른 자리보다 이만큼 위에(떠오르지 않음)
        private const float WordFontSize = 12f;
        private const float WordHeight = 1.3f;       // 결과 글자 · 스킬 이름 한 줄의 높이
        private const float WordSideGap = 0.15f;     // 글자 폭의 양옆에 더 두는 틈

        // 액티브 스킬 이름: 쓴 캐릭터의 HP 바 바로 위(결과 글자처럼 높이 띄우면 붐빌 때 다른 캐릭터 위에 얹혀 누가 썼는지 헷갈린다).
        // 다른 글자와 겹치면 위로 쌓는다(같은 틱에 맞붙은 둘이 쓰는 일이 흔하다). ⚑
        private const float SkillNameAboveHead = 0.7f;

        private sealed class Entry
        {
            public GameObject GameObject;
            public TextMeshPro Text;
            public Vector3 StartPosition;
            public float Age;      // 0 보다 작으면 아직 뜨기 전(늦게 뜨는 숫자)
            public float HalfWidth;
            public float HalfHeight;
            public bool Rises;
        }

        private readonly List<Entry> _entries = new List<Entry>(InitialPoolSize);

        private IBattleManager _battleManager = null;
        private TMP_FontAsset _font = null;
        private GameObject _root = null;

        /// <param name="font">숫자 글꼴. null 이면 TMP 기본 글꼴(숫자는 보인다).</param>
        public void Initialize(IBattleManager battleManager, TMP_FontAsset font)
        {
            _battleManager = battleManager;
            _font = font;

            _root = new GameObject("BattleDamageNumbers");
            for (int i = 0; i < InitialPoolSize; i++)
                _entries.Add(CreateEntry());
        }

        public override void Activate()
        {
            if (_battleManager != null)
            {
                _battleManager.OnBattleEvent -= OnBattleEvent;
                _battleManager.OnBattleEvent += OnBattleEvent;
            }

            base.Activate();
        }

        public override void Deactivate()
        {
            if (_battleManager != null)
                _battleManager.OnBattleEvent -= OnBattleEvent;

            base.Deactivate();
        }

        /// <summary>프레임마다(표현 시간) 떠 있는 숫자를 올리고 흐리게 한다.</summary>
        public override void ChainUpdate()
        {
            base.ChainUpdate();

            float deltaTime = Time.deltaTime;
            for (int i = 0; i < _entries.Count; i++)
            {
                var entry = _entries[i];
                if (entry.GameObject == null || !entry.GameObject.activeSelf)
                    continue;

                entry.Age += deltaTime;
                if (entry.Age < 0f)
                    continue;

                float progress = entry.Age / LifeSec;
                if (progress >= 1f)
                {
                    entry.GameObject.SetActive(false);
                    continue;
                }

                if (entry.Rises)
                    entry.GameObject.transform.position = entry.StartPosition + new Vector3(0f, RiseDistance * progress, 0f);
                entry.Text.alpha = 1f - progress * progress;   // 끝 무렵에 빨리 사라진다
            }
        }

        private void OnBattleEvent(BattleEvent battleEvent)
        {
            if (!IsActive)
                return;

            switch (battleEvent.Kind)
            {
                case BattleEventKind.Hit:
                    if (battleEvent.Value <= 0)
                        return;

                    // 맞은 유닛 = Target.
                    float startY = HeadY(battleEvent.TargetId, battleEvent.Position, out bool isAllyHit);
                    Show(battleEvent.Position.x, startY, battleEvent.Value, isAllyHit ? AllyHitColor : EnemyHitColor);
                    return;

                // 액티브 스킬 — 맞은 유닛에 피해 숫자 · 쓴 유닛 머리 위에 스킬 이름.
                // 이름을 먼저 띄운다(숫자가 이름을 비켜 맞은 유닛 쪽 옆으로 갈 수 있게).
                case BattleEventKind.Skill:
                    ShowSkillName(battleEvent.SourceId);
                    if (battleEvent.Value > 0)
                    {
                        float hitY = HeadY(battleEvent.TargetId, battleEvent.Position, out bool isAllyTarget);
                        Show(battleEvent.Position.x, hitY, battleEvent.Value, isAllyTarget ? AllyHitColor : EnemyHitColor);
                    }

                    return;

                // 강공격의 결과 — 받은 유닛 = Source.
                case BattleEventKind.Guarded:
                    ShowWord(battleEvent.SourceId, battleEvent.Position, "막음", GuardedColor);
                    return;

                case BattleEventKind.Parried:
                    ShowWord(battleEvent.SourceId, battleEvent.Position, "받아침", ParriedColor);
                    return;

                case BattleEventKind.Evaded:
                    ShowWord(battleEvent.SourceId, battleEvent.Position, "피함", EvadedColor);
                    return;

                // 궁극기에서 비켜섬 — 비켜선 유닛 = Source. 맞은 숫자가 없으니 스킬 이름처럼 머리 바로 위에(높이 띄우면 위에 선 다른 기사에게 얹힌다).
                case BattleEventKind.UltDodged:
                    ShowFixedText(battleEvent.Position.x, HeadY(battleEvent.SourceId, battleEvent.Position, out _) + SkillNameAboveHead, "피함", EvadedColor);
                    return;

                // 궁극기 끊김 — 끊긴 유닛 = Target.
                case BattleEventKind.UltBroken:
                    ShowWordBesideNumber(battleEvent.TargetId, battleEvent.Position, "끊김!", UltBrokenColor);
                    return;
            }
        }

        /// <summary>궁극기 · 연계기의 피해 숫자. scale = 보통 숫자의 몇 배 크기 · delaySec = 이만큼 뒤에 뜬다. 깎인 것이 없으면 띄우지 않는다.</summary>
        public void ShowStrongHit(int targetId, Vector2 position, int damage, bool isCombo, float scale, float delaySec)
        {
            if (!IsActive || damage <= 0)
                return;

            float startY = HeadY(targetId, position, out bool isAllyHit);
            Color color = isAllyHit ? AllyHitColor : isCombo ? ComboHitColor : EnemyHitColor;
            Show(position.x, startY, damage, color, scale, delaySec);
        }

        private void ShowWord(int unitId, Vector2 position, string word, Color color)
        {
            float startY = HeadY(unitId, position, out _) + RiseDistance + WordAboveNumber;
            ShowFixedText(position.x, startY, word, color);   // 글자는 상수라 새 문자열을 만들지 않는다
        }

        // 끊은 타격의 피해 숫자 바로 옆에 붙인다 — 숫자 위로 올리면 화면 위쪽에서 싸울 때 궁극기 카드에 가린다.
        private void ShowWordBesideNumber(int unitId, Vector2 position, string word, Color color)
        {
            var entry = Spawn(color, WordFontSize, rises: false);
            if (entry == null)
                return;

            SetFixedText(entry, word);
            float x = position.x;
            float y = HeadY(unitId, position, out _) + RiseDistance * 0.5f;
            AvoidFloatingTexts(entry, ref x, ref y, entry.HalfWidth + NumberWidth * 0.5f + LiftGap);
            Place(entry, x, y);
        }

        // 스킬 이름은 캐릭터의 인스펙터 칸에서 읽는다(비어 있으면 띄우지 않는다). 쓴 유닛의 지금 자리 위.
        private void ShowSkillName(int unitId)
        {
            if (!_battleManager.TryGetCharacter(unitId, out Character character) || !_battleManager.TryGetUnit(unitId, out var unit))
                return;

            string skillName = character.BattleStats?.SkillName;
            if (string.IsNullOrEmpty(skillName))
                return;

            // 인스펙터의 문자열을 그대로 쓴다(새로 만들지 않는다).
            ShowFixedText(unit.Position.x, HeadY(unitId, unit.Position, out _) + SkillNameAboveHead, skillName, SkillNameColor);
        }

        // 떠오르지 않는 글자(결과 글자 · 스킬 이름): 떠 있는 것과 겹치면 위로만 비킨다.
        private void ShowFixedText(float x, float y, string text, Color color)
        {
            var entry = Spawn(color, WordFontSize, rises: false);
            if (entry == null)
                return;

            SetFixedText(entry, text);
            for (int lift = 0; lift < MaxLifts && TryFindOverlap(entry, x, y, out float clearY); lift++)
                y = clearY;

            Place(entry, x, y);
        }

        private static void SetFixedText(Entry entry, string text)
        {
            entry.Text.SetText(text);
            entry.HalfWidth = entry.Text.GetPreferredValues(text).x * 0.5f + WordSideGap;
            entry.HalfHeight = WordHeight * 0.5f;
        }

        // 떠 있는 것과 겹치면 오른쪽 · 왼쪽으로 sideStep 만큼 비키고, 셋 다 막히면 겹친 것 위로 올린다.
        // 붙어 뜬 «12» · «8» 이 «128» 로 읽히던 것을 막는다(12-19).
        private void AvoidFloatingTexts(Entry entry, ref float x, ref float y, float sideStep)
        {
            for (int side = 0; side < 3; side++)
            {
                float candidateX = x + (side == 0 ? 0f : side == 1 ? sideStep : -sideStep);
                if (!TryFindOverlap(entry, candidateX, y, out _))
                {
                    x = candidateX;
                    return;
                }
            }

            for (int lift = 0; lift < MaxLifts && TryFindOverlap(entry, x, y, out float clearY); lift++)
                y = clearY;
        }

        // entry 를 (x, y) 에 띄우면 떠 있는 것과 겹치나. 겹치면 clearY = 그것 위로 비켜 선 높이.
        // 둘 다 떠오르면 사이가 그대로라 지금 자리만 견주고, 한쪽만 떠오르면 떠오르는 길 전체를 견준다.
        private bool TryFindOverlap(Entry entry, float x, float y, out float clearY)
        {
            clearY = y;
            for (int i = 0; i < _entries.Count; i++)
            {
                var other = _entries[i];
                if (other == entry || other.GameObject == null || !other.GameObject.activeSelf)
                    continue;

                if (Mathf.Abs(other.StartPosition.x - x) >= entry.HalfWidth + other.HalfWidth)
                    continue;

                float gap = entry.HalfHeight + other.HalfHeight;
                float otherBottom = other.GameObject.transform.position.y;
                float otherTop = other.Rises && !entry.Rises ? other.StartPosition.y + RiseDistance : otherBottom;
                float top = entry.Rises && !other.Rises ? y + RiseDistance : y;
                if (y >= otherTop + gap || top <= otherBottom - gap)
                    continue;

                clearY = otherTop + gap + LiftGap;
                return true;
            }

            return false;
        }

        // 그 유닛 그림의 위 끝 + 틈(못 읽으면 발에서 FallbackHeight 위). 아군인지도 알려 준다.
        private float HeadY(int unitId, Vector2 position, out bool isAlly)
        {
            float startY = position.y + FallbackHeight;
            isAlly = false;

            if (_battleManager.TryGetCharacter(unitId, out Character character))
            {
                isAlly = character.BattleTeam == BattleTeam.Ally;
                if (character.TryGetVisualTop(out float topY))
                    startY = topY + AboveHeadGap;
            }

            return startY;
        }

        private void Show(float x, float y, int value, Color color, float scale = 1f, float delaySec = 0f)
        {
            var entry = Spawn(color, FontSize * scale, rises: true);
            if (entry == null)
                return;

            if (delaySec > 0f)
            {
                entry.Age = -delaySec;
                entry.Text.alpha = 0f;
            }

            entry.Text.SetText("{0}", value);   // 형식 인자로 넘겨 문자열을 새로 만들지 않는다
            entry.HalfWidth = NumberWidth * scale * 0.5f;
            entry.HalfHeight = NumberHeight * scale * 0.5f;
            AvoidFloatingTexts(entry, ref x, ref y, entry.HalfWidth * 2f);
            Place(entry, x, y);
        }

        // 숫자 · 글자가 같은 글자 오브젝트를 돌려 쓰므로 띄울 때마다 모양을 맞춘다. 자리는 Place 가 정한 뒤에 켠다.
        private Entry Spawn(Color color, float fontSize, bool rises)
        {
            var entry = GetFreeEntry();
            if (entry == null)
                return null;

            entry.Age = 0f;
            entry.Rises = rises;
            entry.Text.color = color;
            entry.Text.alpha = 1f;
            entry.Text.fontSize = fontSize;
            return entry;
        }

        private static void Place(Entry entry, float x, float y)
        {
            entry.StartPosition = new Vector3(x, y, 0f);
            entry.GameObject.transform.position = entry.StartPosition;
            entry.GameObject.SetActive(true);
        }

        private Entry GetFreeEntry()
        {
            for (int i = 0; i < _entries.Count; i++)
            {
                var entry = _entries[i];
                if (entry.GameObject != null && !entry.GameObject.activeSelf)
                    return entry;
            }

            // 다 쓰이고 있으면 하나 늘린다(장면과 함께 파괴됐으면 만들지 않는다).
            if (_root == null)
                return null;

            var created = CreateEntry();
            _entries.Add(created);
            return created;
        }

        private Entry CreateEntry()
        {
            var textObject = new GameObject("DamageNumber");
            textObject.transform.SetParent(_root.transform, false);
            textObject.SetActive(false);

            var text = textObject.AddComponent<TextMeshPro>();
            if (_font != null)
                text.font = _font;
            text.fontSize = FontSize;
            text.fontStyle = FontStyles.Bold;
            text.alignment = TextAlignmentOptions.Center;
            text.textWrappingMode = TextWrappingModes.NoWrap;
            text.outlineWidth = OutlineWidth;
            text.outlineColor = new Color32(0, 0, 0, 255);

            var renderer = text.GetComponent<MeshRenderer>();
            renderer.sortingLayerName = SortingLayerName;
            renderer.sortingOrder = SortingOrder;

            return new Entry { GameObject = textObject, Text = text };
        }
    }
}
