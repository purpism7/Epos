using System.Collections.Generic;
using UnityEngine;

using Battles.Simulation;
using Characters;
using Commons;
using Managers;

namespace Battles.Posture
{
    /// <summary>
    /// 성향 몸짓(표현 전용 · 할 일 2-4 «가장 싼 꼴» ⚑) — 서 있는 기사는 성향의 버릇을, 걷기 시작한 기사는 성향의 첫 동작을 그림(스파인)에만 얹는다.
    /// 시뮬 유닛은 읽기만 한다(자리 · 판단 불변). 무엇을 얼마나 움직이는지는 DispositionPosture 가 정하고, 여기서는 그림의 자리 · 기울기 · 크기에 옮기기만 한다.
    /// - 캐릭터 뿌리(자리는 시뮬이 정함)는 두고 그 아래 스파인 그림만 움직인다. 체력 막대 · 막기 고리는 뿌리에 붙어 있어 흔들리지 않고, 가려진 기사 윤곽은 그림에 붙어 함께 움직인다.
    /// - 몸짓이 없을 때(성향 없음 · 다른 다섯 성향 · 쓰러짐 · 치기 · 막기 …)는 처음 값으로 되돌려 둔다. 세기는 부드럽게 오르내린다(갑자기 튀지 않게).
    /// - 그림에 얹는 값은 DispositionPosture.StepToward 로 빠르기 상한 안에서만 바꾼다(한 프레임에 건너뛰면 잔상처럼 여러 개로 보인다 — 12-20 플레이 판정).
    /// </summary>
    public sealed class BattleDispositionPostures : Entity
    {
        private const int MaxUnits = 64;
        // ⚑ 몸 높이(월드) — 모든 기사가 같다. 기사 그림들은 화면에서 같은 키로 보이고(카메라가 기사 키를 화면 세로의 15%로 맞춤 — 그 키 ≈ 3),
        // 그림 상자는 창 · 효과 조각까지 들어가 재는 순간마다 크게 달라진다(한 기사만 두 배로 잰 일이 있었다).
        private const float BodyHeight = 3f;
        private const float WeightChangePerSec = 4f;        // 세기가 0 → 1 로 가는 데 0.25초
        private const float MinStandSecForWalkStart = 0.3f; // 이만큼 서 있다가 걸어야 첫 동작(쫓기 사이의 짧은 멈춤은 세지 않는다)

        private sealed class Pose
        {
            public Character Character;
            public Transform Body;
            public Vector3 BaseLocalPosition;
            public Quaternion BaseLocalRotation;
            public Vector3 BaseLocalScale;
            public bool IsApplied;
            public PostureSample Shown = PostureSample.Identity;   // 지금 그림에 얹힌 몸짓
            public float Weight;
            public float Clock;
            public float StandSec;
            public float WalkStartAge = -1f;
            public float FacingSign = 1f;
        }

        private readonly List<Pose> _poses = new List<Pose>(8);
        private IBattleManager _battleManager = null;

        /// <summary>끄면 몸짓이 부드럽게 사라진다(켜고 끄며 견줘 보려고 — 플레이 중에 바꿀 수 있다).</summary>
        public bool IsShown { get; set; } = true;

        public void Initialize(IBattleManager battleManager)
        {
            _battleManager = battleManager;
        }

        public override void Deactivate()
        {
            RestoreAll();
            base.Deactivate();
        }

        public override void ChainUpdate()
        {
            base.ChainUpdate();
            if (!IsActive || _battleManager == null)
                return;

            float deltaTime = Time.deltaTime;
            for (int unitId = 0; unitId < MaxUnits && _battleManager.TryGetUnit(unitId, out var unit); unitId++)
            {
                var pose = GetPose(unitId);
                if (pose != null)
                    Present(pose, unitId, unit, deltaTime);
            }
        }

        private Pose GetPose(int unitId)
        {
            while (_poses.Count <= unitId)
                _poses.Add(new Pose());

            var pose = _poses[unitId];
            if (!_battleManager.TryGetCharacter(unitId, out var character) || character == null)
                return null;

            // 처음이거나 캐릭터가 바뀌었으면(유니티 null 포함) 그림을 다시 찾는다.
            if (pose.Character != character || pose.Body == null)
            {
                var skeleton = character.SkeletonAnimation;
                if (skeleton == null)
                    return null;

                _poses[unitId] = pose = new Pose
                {
                    Character = character,
                    Body = skeleton.transform,
                    BaseLocalPosition = skeleton.transform.localPosition,
                    BaseLocalRotation = skeleton.transform.localRotation,
                    BaseLocalScale = skeleton.transform.localScale,
                    StandSec = MinStandSecForWalkStart,   // 판 시작 = 서 있다가 나서는 순간(첫 동작이 한 번에 보인다)
                };
            }

            return pose;
        }

        private void Present(Pose pose, int unitId, BattleUnit unit, float deltaTime)
        {
            var disposition = unit.Disposition;
            bool hasPosture = IsShown && !unit.IsDown && DispositionPosture.HasPosture(disposition);

            if (unit.LookDirection.x > 0.01f)
                pose.FacingSign = 1f;
            else if (unit.LookDirection.x < -0.01f)
                pose.FacingSign = -1f;

            // 걷기 시작: 한동안 서 있다가 걷거나 쫓기 시작한 순간.
            if (unit.Activity == BattleUnitActivity.Idle)
            {
                pose.StandSec += deltaTime;
            }
            else
            {
                if (hasPosture && pose.StandSec >= MinStandSecForWalkStart && DispositionPosture.IsWalking(unit.Activity))
                    pose.WalkStartAge = 0f;
                pose.StandSec = 0f;
            }

            float targetWeight = hasPosture ? DispositionPosture.WeightFor(unit.Activity) : 0f;
            pose.Weight = Mathf.MoveTowards(pose.Weight, targetWeight, WeightChangePerSec * deltaTime);
            if (!hasPosture)
                pose.WalkStartAge = -1f;

            var target = PostureSample.Identity;
            if (pose.Weight > 0f || pose.WalkStartAge >= 0f)
            {
                pose.Clock += deltaTime;
                float phase = pose.Clock / DispositionPosture.BeatSec(unitId) + DispositionPosture.PhaseOffset(unitId);
                target = DispositionPosture.Habit(disposition, phase).Weighted(pose.Weight);

                if (pose.WalkStartAge >= 0f)
                {
                    float progress = pose.WalkStartAge / DispositionPosture.WalkStartSec;
                    if (progress >= 1f)
                        pose.WalkStartAge = -1f;
                    else
                        target = target.Plus(DispositionPosture.WalkStart(disposition, progress, pose.FacingSign));

                    if (pose.WalkStartAge >= 0f)
                        pose.WalkStartAge += deltaTime;
                }
            }

            pose.Shown = DispositionPosture.StepToward(pose.Shown, target, deltaTime);

            // 몸짓이 다 빠지고 원래 자리에 닿았을 때만 그림을 처음 값으로 돌린다(박자도 처음부터).
            if (pose.Weight <= 0f && pose.WalkStartAge < 0f && DispositionPosture.IsSame(pose.Shown, PostureSample.Identity))
            {
                pose.Shown = PostureSample.Identity;
                pose.Clock = 0f;
                Restore(pose);
                return;
            }

            Apply(pose, pose.Shown);
        }

        private static void Apply(Pose pose, in PostureSample sample)
        {
            var body = pose.Body;
            if (body == null)
                return;

            // 자리는 월드 길이(몸 높이의 몫)로 정하고 부모 크기로 나눠 그림의 로컬 자리로 바꾼다.
            Vector3 parentScale = body.parent != null ? body.parent.lossyScale : Vector3.one;
            float scaleX = Mathf.Abs(parentScale.x) > 0.0001f ? parentScale.x : 1f;
            float scaleY = Mathf.Abs(parentScale.y) > 0.0001f ? parentScale.y : 1f;
            var offset = new Vector3(sample.OffsetX * BodyHeight / scaleX, sample.OffsetY * BodyHeight / scaleY, 0f);

            body.localPosition = pose.BaseLocalPosition + offset;
            body.localRotation = pose.BaseLocalRotation * Quaternion.Euler(0f, 0f, sample.Tilt);
            body.localScale = new Vector3(pose.BaseLocalScale.x * sample.ScaleX, pose.BaseLocalScale.y * sample.ScaleY, pose.BaseLocalScale.z);
            pose.IsApplied = true;
        }

        private static void Restore(Pose pose)
        {
            if (!pose.IsApplied)
                return;

            pose.IsApplied = false;
            if (pose.Body == null)
                return;

            pose.Body.localPosition = pose.BaseLocalPosition;
            pose.Body.localRotation = pose.BaseLocalRotation;
            pose.Body.localScale = pose.BaseLocalScale;
        }

        private void RestoreAll()
        {
            for (int i = 0; i < _poses.Count; i++)
            {
                var pose = _poses[i];
                pose.Weight = 0f;
                pose.WalkStartAge = -1f;
                pose.Shown = PostureSample.Identity;
                pose.Clock = 0f;
                Restore(pose);
            }
        }
    }
}
