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
        private const float FontSize = 9f;
        private const float OutlineWidth = 0.35f;
        private const int SortingOrder = 32010;      // HP 바(32000 · 32001)보다 위
        private const string SortingLayerName = "Character";

        private static readonly Color EnemyHitColor = new Color(1f, 1f, 1f, 1f);
        private static readonly Color AllyHitColor = new Color(1f, 0.55f, 0.5f, 1f);

        private sealed class Entry
        {
            public GameObject GameObject;
            public TextMeshPro Text;
            public Vector3 StartPosition;
            public float Age;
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

                entry.GameObject.transform.position = entry.StartPosition + new Vector3(0f, RiseDistance * progress, 0f);
                entry.Text.alpha = 1f - progress * progress;   // 끝 무렵에 빨리 사라진다
            }
        }

        private void OnBattleEvent(BattleEvent battleEvent)
        {
            if (!IsActive || battleEvent.Kind != BattleEventKind.Hit || battleEvent.Value <= 0)
                return;

            Vector2 position = battleEvent.Position;
            float startY = position.y + FallbackHeight;
            bool isAllyHit = false;

            if (_battleManager.TryGetCharacter(battleEvent.TargetId, out Character character))
            {
                isAllyHit = character.BattleTeam == BattleTeam.Ally;
                if (character.TryGetVisualTop(out float topY))
                    startY = topY + AboveHeadGap;
            }

            Show(position.x, startY, battleEvent.Value, isAllyHit ? AllyHitColor : EnemyHitColor);
        }

        private void Show(float x, float y, int value, Color color)
        {
            var entry = GetFreeEntry();
            if (entry == null)
                return;

            float side = ((_spawnCount++ % 3) - 1) * SideStep;
            entry.StartPosition = new Vector3(x + side, y, 0f);
            entry.Age = 0f;
            entry.GameObject.transform.position = entry.StartPosition;
            entry.Text.color = color;
            entry.Text.alpha = 1f;
            entry.Text.SetText("{0}", value);   // 형식 인자로 넘겨 문자열을 새로 만들지 않는다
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
