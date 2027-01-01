using UnityEngine;

namespace Battles.Simulation
{
    /// <summary>
    /// 궁극기 예고에서 비켜서기(🔵 항목 정의 3-20 — 판단력이 높으면 예고 원에서 비켜서고, 낮으면 옆 동료를 노린 원 안에 그대로 서 있어도 된다).
    /// 꼴은 위협 점수 한 장 4절의 첫 판 · 값은 ⚑. 걸어서만 비켜선다(대시는 예고 강공격의 것 🔵 3-30). 버팀 · 무력화는 아직 없다.
    /// 판단 규칙에 주지 않으면 꺼져 있다(넣기 전과 같다). 잘못된 값(음수 · NaN · 무한대)은 0 으로 고쳐 쓴다.
    /// </summary>
    public readonly struct UltimateDodgeRules
    {
        public bool Enabled { get; }
        /// <summary>남은 예고에서 이만큼(초)을 뺀 시간 안에 걸어 나갈 수 없으면 비켜서지 않고 하던 일을 한다(헛걸음 안 함).</summary>
        public float ReactSec { get; }
        /// <summary>범위 가장자리에서 이만큼은 나가야 비켜선 것이다(걸어 나갈 수 있는지를 이 거리로 본다).</summary>
        public float Margin { get; }
        /// <summary>나가기 시작하면 이만큼 밖까지 나간다(발만 걸치지 않고 몸이 다 빠져나오게). Margin 보다 작으면 Margin 으로 쓴다.</summary>
        public float ClearMargin { get; }
        /// <summary>남은 예고가 이 초 이하면 «곧 터진다»로 친다(판단력이 낮은 기사는 그때에야 알아챈다).</summary>
        public float ConcreteSec { get; }

        public UltimateDodgeRules(bool enabled, float reactSec, float margin, float clearMargin, float concreteSec)
        {
            Enabled = enabled;
            ReactSec = FiniteNonNegative(reactSec);
            Margin = FiniteNonNegative(margin);
            ClearMargin = Mathf.Max(Margin, FiniteNonNegative(clearMargin));
            ConcreteSec = FiniteNonNegative(concreteSec);
        }

        /// <summary>⚑ 반응 0.4초 = 통의 값 그대로(판단 차례 한 번 — 절반으로 줄이면 궁극기 절반이 아무도 못 맞힌다) · 여유는 통의 0.15 × 2.5 · 곧 터짐은 예고처럼 절반(1.2 → 0.6초) · 몸이 빠져나오는 여유 1.2(몸 반경 1 + 조금).</summary>
        public static UltimateDodgeRules Default => new UltimateDodgeRules(true, 0.4f, 0.375f, 1.2f, 0.6f);

        /// <summary>비켜서지 않는다.</summary>
        public static UltimateDodgeRules Off => default;

        private static float FiniteNonNegative(float value)
        {
            return value > 0f && !float.IsInfinity(value) ? value : 0f;
        }
    }

    /// <summary>
    /// 궁극기 하나가 한 유닛을 맞히는 범위 = 선분 From~To 의 둘레 HalfWidth + To 둘레 EndRadius(BattleSimulation 의 타격 판정과 같은 잣대).
    /// 내려찍기 · 광역 마법은 From = To(원 하나), 관통 돌진은 길 + 끝 둘레.
    /// </summary>
    internal readonly struct UltimateArea
    {
        private const float MinLength = 0.0001f;

        private readonly Vector2 _from;
        private readonly Vector2 _to;
        private readonly float _halfWidth;
        private readonly float _endRadius;

        private UltimateArea(Vector2 from, Vector2 to, float halfWidth, float endRadius)
        {
            _from = from;
            _to = to;
            _halfWidth = halfWidth;
            _endRadius = endRadius;
        }

        public static UltimateArea Of(BattleUnit caster, BattleUnit target)
        {
            var spec = caster.Ultimate;
            return spec.StrikesAroundAim
                ? new UltimateArea(caster.UltAim, caster.UltAim, spec.Radius, 0f)
                : new UltimateArea(caster.Position, caster.UltAim, spec.Radius + target.BodyRadius, spec.EndDamage > 0 ? spec.EndRadius : 0f);
        }

        public bool Contains(Vector2 point, float margin)
        {
            float halfWidth = _halfWidth + margin;
            if ((point - ClosestOnPath(point)).sqrMagnitude <= halfWidth * halfWidth)
                return true;

            float endRadius = _endRadius + margin;
            return _endRadius > 0f && (point - _to).sqrMagnitude <= endRadius * endRadius;
        }

        /// <summary>
        /// 나갈 쪽(단위 벡터) = 선분의 가장 가까운 점에서 나에게로. 그 점에서 centerSlack 안이면 쪽을 가릴 수 없다고 보고
        /// 원은 자기 진영 쪽, 길은 화면 위쪽 옆으로 나간다(두 편이 좌우 거울이 되게).
        /// </summary>
        public Vector2 EscapeDirection(Vector2 point, BattleTeam team, float centerSlack)
        {
            Vector2 away = point - ClosestOnPath(point);
            float length = away.magnitude;
            if (length > Mathf.Max(centerSlack, MinLength))
                return away / length;

            Vector2 path = _to - _from;
            float pathLength = path.magnitude;
            if (pathLength <= MinLength)
                return team == BattleTeam.Ally ? Vector2.left : Vector2.right;

            Vector2 side = new Vector2(-path.y, path.x) / pathLength;
            return side.y < 0f ? -side : side;
        }

        /// <summary>point 에서 EscapeDirection 쪽으로 곧게 나가 범위(+ margin) 밖에 닿기까지의 거리. 이미 밖이면 0.</summary>
        public float ExitDistance(Vector2 point, Vector2 direction, float margin)
        {
            // 나가는 쪽은 선분에서 멀어지는 쪽이라 지금 밖에 있는 원에는 새로 들어가지 않는다 → 두 범위의 거리 가운데 긴 것.
            Vector2 closest = ClosestOnPath(point);
            float distance = ExitDistance(closest, _halfWidth + margin, point, direction);
            return _endRadius > 0f ? Mathf.Max(distance, ExitDistance(_to, _endRadius + margin, point, direction)) : distance;
        }

        /// <summary>범위 밖의 point 에서 가장 가까운 가장자리의 바깥쪽(단위 벡터) — 다시 들어가려는 걸음을 가장자리를 따라 흘릴 때 쓴다.</summary>
        public Vector2 BoundaryNormal(Vector2 point)
        {
            Vector2 fromPath = point - ClosestOnPath(point);
            Vector2 fromEnd = point - _to;
            bool isEndNearer = _endRadius > 0f && fromEnd.magnitude - _endRadius < fromPath.magnitude - _halfWidth;
            return (isEndNearer ? fromEnd : fromPath).normalized;
        }

        private Vector2 ClosestOnPath(Vector2 point)
        {
            Vector2 path = _to - _from;
            float sqrLength = path.sqrMagnitude;
            return sqrLength > MinLength * MinLength
                ? _from + path * Mathf.Clamp01(Vector2.Dot(point - _from, path) / sqrLength)
                : _to;
        }

        // 원 안의 point 에서 direction 쪽으로 나가 원 밖에 닿기까지의 거리. 밖이면 0.
        private static float ExitDistance(Vector2 center, float radius, Vector2 point, Vector2 direction)
        {
            Vector2 fromCenter = point - center;
            float outside = fromCenter.sqrMagnitude - radius * radius;
            if (outside >= 0f)
                return 0f;

            float along = Vector2.Dot(fromCenter, direction);
            return Mathf.Sqrt(along * along - outside) - along;
        }
    }
}
