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
    /// - 아군이 맞으면 붉은 숫자, 적이 맞으면 흰 숫자(⚑). 같은 틱에 먼저 0 이 되어 깎인 것이 없으면(값 0) 띄우지 않는다.
    /// - 글자 오브젝트는 처음에 미리 만들어 돌려 쓴다(전투 중 새로 만들지 않음 — 결정론 규약 3-2). 모자라면 하나씩 늘린다.
    /// - 강공격의 결과는 숫자 위에 짧은 글자로 띄운다: 막음(Guarded) · 받아침(Parried) · 피함(Evaded)(⚑ — 엉킨 자리의 겹침을 늘리지 않게 셋만).
    ///   글자는 떠오르지 않고 숫자가 떠오르는 띠 위에 머문다(앞서 뜬 숫자가 올라와 글자를 덮지 않게).
    ///   글자는 숫자보다 크고 굵게 · 테두리를 얇게 쓴다(테두리가 두꺼우면 작은 화면에서 채움 색이 묻혀 셋의 색이 갈리지 않는다).
    /// </summary>
    public sealed class BattleDamageNumbers : Entity
    {
        // ── ⚑ 임시값 ──
        private const int InitialPoolSize = 16;
        private const float LifeSec = 0.7f;
        private const float AboveHeadGap = 1.1f;     // 맞은 캐릭터 그림의 위 끝에서 이만큼 위(HP 바에 걸치지 않게)에서 떠오른다
        private const float FallbackHeight = 2.2f;   // 그림 높이를 못 읽으면 발(시뮬 자리)에서 이만큼 위
        private const float RiseDistance = 0.8f;
        private const float SideStep = 0.3f;         // 같은 자리에 연달아 뜨면 겹치지 않게 좌 · 가운데 · 우로 번갈아
        private const float NumberWidth = 2f;        // 떠 있는 숫자와 가로로 이보다 가깝고(두 자리 숫자 폭 ≈ 1.2 + 틈 — 1.2 는 붙어 «3013» 으로 읽혔다)
        private const float NumberHeight = 0.8f;     // 세로로 이보다 가까우면 겹친 것 — 옆(오른쪽 · 왼쪽)으로, 그래도 겹치면 위로 비킨다 ⚑
        private const int NumberMaxStack = 4;
        private const float FontSize = 9f;
        private const float OutlineWidth = 0.35f;
        private const int SortingOrder = 32010;      // HP 바(32000 · 32001)보다 위
        private const string SortingLayerName = "Character";

        private static readonly Color EnemyHitColor = new Color(1f, 1f, 1f, 1f);
        private static readonly Color AllyHitColor = new Color(1f, 0.55f, 0.5f, 1f);
        private static readonly Color GuardedColor = new Color(0.45f, 0.85f, 1f, 1f);
        private static readonly Color ParriedColor = new Color(1f, 0.85f, 0.3f, 1f);
        private static readonly Color EvadedColor = new Color(0.85f, 1f, 0.85f, 1f);
        private static readonly Color SkillNameColor = new Color(0.95f, 0.97f, 1f, 1f);  // 액티브 스킬 이름(⚑ 흰색 — 금색은 화면에 한 곳: 궁극기 컷인의 섬광 · 호응 끈)

        private const float WordAboveNumber = 1.1f;  // 결과 글자는 피해 숫자가 다 떠오른 자리보다 이만큼 위에(떠오르지 않음)
        private const float WordFontSize = 12f;
        private const float WordOutlineWidth = 0.2f;

        // 액티브 스킬 이름: 쓴 캐릭터의 HP 바 바로 위(결과 글자처럼 높이 띄우면 붐빌 때 다른 캐릭터 위에 얹혀 누가 썼는지 헷갈린다).
        // 다른 스킬 이름과 겹치면 한 줄씩 위로 쌓는다(같은 틱에 맞붙은 둘이 쓰는 일이 흔하다). ⚑
        private const float SkillNameAboveHead = 0.7f;
        private const float SkillNameLineHeight = 1.3f;
        private const float SkillNameOverlapWidth = 5f;   // 가로로 이보다 가까우면 겹친 것으로 본다(이름 넉 자 너비쯤)
        private const int SkillNameMaxStack = 4;

        private sealed class Entry
        {
            public GameObject GameObject;
            public TextMeshPro Text;
            public Vector3 StartPosition;
            public float Age;
            public bool Rises;
            public bool IsSkillName;
            public bool IsNumber;
        }

        private readonly List<Entry> _entries = new List<Entry>(InitialPoolSize);

        private IBattleManager _battleManager = null;
        private TMP_FontAsset _font = null;
        private GameObject _root = null;
        private int _spawnCount = 0;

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
                case BattleEventKind.UltHit:   // 궁극기 · 호응의 타격도 같은 피해 숫자
                    if (battleEvent.Value <= 0)
                        return;

                    // 맞은 유닛 = Target.
                    float startY = HeadY(battleEvent.TargetId, battleEvent.Position, out bool isAllyHit);
                    Show(battleEvent.Position.x, startY, battleEvent.Value, isAllyHit ? AllyHitColor : EnemyHitColor);
                    return;

                // 액티브 스킬 — 맞은 유닛에 피해 숫자 · 쓴 유닛 머리 위에 스킬 이름.
                case BattleEventKind.Skill:
                    if (battleEvent.Value > 0)
                    {
                        float hitY = HeadY(battleEvent.TargetId, battleEvent.Position, out bool isAllyTarget);
                        Show(battleEvent.Position.x, hitY, battleEvent.Value, isAllyTarget ? AllyHitColor : EnemyHitColor);
                    }

                    ShowSkillName(battleEvent.SourceId);
                    return;

                // 강공격의 결과 — 받은 유닛 = Source.
                case BattleEventKind.Guarded:
                    ShowWord(battleEvent, "막음", GuardedColor);
                    return;

                case BattleEventKind.Parried:
                    ShowWord(battleEvent, "받아침", ParriedColor);
                    return;

                case BattleEventKind.Evaded:
                    ShowWord(battleEvent, "피함", EvadedColor);
                    return;
            }
        }

        private void ShowWord(BattleEvent battleEvent, string word, Color color)
        {
            float startY = HeadY(battleEvent.SourceId, battleEvent.Position, out _) + RiseDistance + WordAboveNumber;
            var entry = Spawn(battleEvent.Position.x, startY, color, sideStep: false, rises: false);
            if (entry == null)
                return;

            SetStyle(entry, WordFontSize, FontStyles.Bold, WordOutlineWidth);
            entry.Text.SetText(word);   // 글자는 상수라 새 문자열을 만들지 않는다
            entry.GameObject.SetActive(true);
        }

        // 스킬 이름은 캐릭터의 인스펙터 칸에서 읽는다(비어 있으면 띄우지 않는다). 쓴 유닛의 지금 자리 위.
        private void ShowSkillName(int unitId)
        {
            if (!_battleManager.TryGetCharacter(unitId, out Character character) || !_battleManager.TryGetUnit(unitId, out var unit))
                return;

            string skillName = character.BattleStats?.SkillName;
            if (string.IsNullOrEmpty(skillName))
                return;

            float x = unit.Position.x;
            float startY = StackAboveSkillNames(x, HeadY(unitId, unit.Position, out _) + SkillNameAboveHead);
            var entry = Spawn(x, startY, SkillNameColor, sideStep: false, rises: false);
            if (entry == null)
                return;

            entry.IsSkillName = true;
            SetStyle(entry, WordFontSize, FontStyles.Bold, WordOutlineWidth);
            entry.Text.SetText(skillName);   // 인스펙터의 문자열을 그대로 쓴다(새로 만들지 않는다)
            entry.GameObject.SetActive(true);
        }

        // 떠 있는 다른 스킬 이름과 겹치면 그 위 줄로 올린다(몇 번까지).
        private float StackAboveSkillNames(float x, float y)
        {
            for (int pass = 0; pass < SkillNameMaxStack; pass++)
            {
                bool moved = false;
                for (int i = 0; i < _entries.Count; i++)
                {
                    var other = _entries[i];
                    if (!other.IsSkillName || other.GameObject == null || !other.GameObject.activeSelf)
                        continue;

                    if (Mathf.Abs(other.StartPosition.x - x) < SkillNameOverlapWidth && Mathf.Abs(other.StartPosition.y - y) < SkillNameLineHeight)
                    {
                        y = other.StartPosition.y + SkillNameLineHeight;
                        moved = true;
                    }
                }

                if (!moved)
                    break;
            }

            return y;
        }

        // 떠 있는 피해 숫자(지금 자리)와 겹치면 오른쪽 · 왼쪽으로 한 숫자 폭만큼 비키고, 셋 다 막히면 겹친 숫자 위로 올린다.
        // 붙어 뜬 «12» · «8» 이 «128» 로 읽히던 것을 막는다(12-19).
        private void AvoidFloatingNumbers(ref float x, ref float y)
        {
            float baseX = x;
            for (int side = 0; side < 3; side++)
            {
                float candidateX = baseX + (side == 0 ? 0f : side == 1 ? NumberWidth : -NumberWidth);
                if (!OverlapsFloatingNumber(candidateX, y, out _))
                {
                    x = candidateX;
                    return;
                }
            }

            for (int pass = 0; pass < NumberMaxStack && OverlapsFloatingNumber(x, y, out float otherY); pass++)
                y = otherY + NumberHeight;
        }

        private bool OverlapsFloatingNumber(float x, float y, out float otherY)
        {
            otherY = y;
            for (int i = 0; i < _entries.Count; i++)
            {
                var other = _entries[i];
                if (!other.IsNumber || other.GameObject == null || !other.GameObject.activeSelf)
                    continue;

                Vector3 position = other.GameObject.transform.position;
                if (Mathf.Abs(position.x - x) < NumberWidth && Mathf.Abs(position.y - y) < NumberHeight)
                {
                    otherY = position.y;
                    return true;
                }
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

        private void Show(float x, float y, int value, Color color)
        {
            AvoidFloatingNumbers(ref x, ref y);
            var entry = Spawn(x, y, color, sideStep: false, rises: true);
            if (entry == null)
                return;

            entry.IsNumber = true;
            SetStyle(entry, FontSize, FontStyles.Normal, OutlineWidth);
            entry.Text.SetText("{0}", value);   // 형식 인자로 넘겨 문자열을 새로 만들지 않는다
            entry.GameObject.SetActive(true);
        }

        private Entry Spawn(float x, float y, Color color, bool sideStep, bool rises)
        {
            var entry = GetFreeEntry();
            if (entry == null)
                return null;

            float side = sideStep ? ((_spawnCount++ % 3) - 1) * SideStep : 0f;
            entry.StartPosition = new Vector3(x + side, y, 0f);
            entry.Age = 0f;
            entry.Rises = rises;
            entry.IsSkillName = false;
            entry.IsNumber = false;
            entry.GameObject.transform.position = entry.StartPosition;
            entry.Text.color = color;
            entry.Text.alpha = 1f;
            return entry;
        }

        // 숫자 · 글자가 같은 글자 오브젝트를 돌려 쓰므로 띄울 때마다 모양을 맞춘다(값이 같으면 TMP 가 아무 일도 하지 않는다).
        private static void SetStyle(Entry entry, float fontSize, FontStyles fontStyle, float outlineWidth)
        {
            entry.Text.fontSize = fontSize;
            entry.Text.fontStyle = fontStyle;
            entry.Text.outlineWidth = outlineWidth;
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
