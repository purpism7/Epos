using System.Collections.Generic;
using Battles.Simulation;

namespace Battles.Speech
{
    /// <summary>까닭 말풍선을 띄우는 계기(판단 종류). 판단이 바뀐 순간의 까닭 하나에 하나.</summary>
    public enum SpeechTrigger
    {
        None = 0,
        Weakest = 1,
        Backline = 2,
        Duel = 3,
        Cluster = 4,
        Protect = 5,
        Guard = 6,
        Counter = 7,
        Help = 8,
        /// <summary>자리 지킴(라인 고수 — 칸으로 감).</summary>
        Hold = 9,
        /// <summary>뒤에 섬(후방 유지 — 앞 아군 뒤로 감).</summary>
        Rear = 10,
        /// <summary>물러서는 적을 쫓음.</summary>
        Chase = 11,
        Retreat = 12,
        /// <summary>물러섬이 끝나 돌아옴.</summary>
        Return = 13,
        /// <summary>동료가 치는 적을 함께 침(유연형 방침).</summary>
        Together = 14,
        /// <summary>적이 몰린 곳을 피해 다른 적을 고름(대담성이 낮은 기사).</summary>
        Wary = 15,
    }

    /// <summary>말풍선 꼴(«판단이 읽히게 한 장» 4-1 — 시험 A 는 셋만).</summary>
    public enum SpeechForm
    {
        /// <summary>둥근 풍선 · 보통 글씨.</summary>
        Normal = 0,
        /// <summary>가시 돋친 풍선 · 굵은 글씨 · 튀어나올 때 커졌다 줄어듦.</summary>
        Shout = 1,
        /// <summary>구름 풍선 · 작은 동그라미 셋 · 작고 흐린 글씨.</summary>
        Whisper = 2,
    }

    /// <summary>
    /// 까닭 말풍선의 문구 표 ⚑ — «까닭을 성향의 말투로»(🔵 제제 2026-11-28). 계기마다 세 벌(같은 기사가 같은 말을 되풀이하지 않게 돌려 쓴다).
    /// 낱말 규칙(⚑ «판단이 읽히게 한 장» 4-2): 보통 6자 · 외침 5자 · 속말(«…» 포함) 5자 · 최대 8자(띄어쓰기 · 문장부호 빼고 셈).
    /// 말투가 따로 있는 성향 = 결투 선호 · 보호 우선 · 후방 유지 · 라인 고수(+ 위험 회피 · 추격 집착 · 전방 돌파의 제 계기) — 나머지는 기본 말투.
    /// 문구는 시험판(통)의 «의도 글» · «성향 대사»에서 출발한 ⚑ 보기다(인물 말투는 메인컨셉 쪽 일과 겹칠 수 있다).
    /// </summary>
    public static class ReasonSpeechTable
    {
        public const int LinesPerTrigger = 3;

        private static readonly Dictionary<SpeechTrigger, string[]> DefaultLines = new Dictionary<SpeechTrigger, string[]>
        {
            { SpeechTrigger.Weakest, new[] { "다친 놈부터", "마무리한다", "약한 쪽부터" } },
            { SpeechTrigger.Backline, new[] { "뒤를 친다", "뒷줄을 노린다", "뒤로 파고든다" } },
            { SpeechTrigger.Duel, new[] { "강한 놈 나와!", "겨뤄 보자!", "센 놈부터!" } },
            { SpeechTrigger.Cluster, new[] { "뭉친 곳으로", "모인 데를 친다", "한꺼번에 친다" } },
            { SpeechTrigger.Protect, new[] { "막아선다", "손대지 마라", "내 뒤로!" } },
            { SpeechTrigger.Guard, new[] { "곁을 지킨다", "옆에 붙는다", "곁에 선다" } },
            { SpeechTrigger.Counter, new[] { "반격!", "덤벼라!", "받아친다!" } },
            { SpeechTrigger.Help, new[] { "돕는다!", "내가 간다!", "거든다!" } },
            { SpeechTrigger.Hold, new[] { "자리 지킨다", "선을 지킨다", "여기 선다" } },
            { SpeechTrigger.Rear, new[] { "뒤에서…", "간격 유지…", "기다린다…" } },
            { SpeechTrigger.Chase, new[] { "안 놓친다!", "도망 못 가!", "쫓는다!" } },
            { SpeechTrigger.Retreat, new[] { "빠진다…!", "물러선다", "잠시 뺀다" } },
            { SpeechTrigger.Return, new[] { "다시 간다", "돌아왔다", "다시 붙는다" } },
            { SpeechTrigger.Together, new[] { "같이 치자!", "함께 친다!", "저놈부터!" } },
            { SpeechTrigger.Wary, new[] { "저긴 많아…", "저긴 싫어…", "빈 쪽으로…" } },
        };

        private static readonly Dictionary<(BattleDisposition, SpeechTrigger), string[]> ToneLines = new Dictionary<(BattleDisposition, SpeechTrigger), string[]>
        {
            // 결투 선호 — 짧고 당당하게(«~다!»).
            { (BattleDisposition.Duel, SpeechTrigger.Duel), new[] { "강한 놈, 나와!", "너와 겨룬다!", "상대는 너다!" } },
            { (BattleDisposition.Duel, SpeechTrigger.Counter), new[] { "덤벼라!", "받아 주마!", "와라!" } },
            { (BattleDisposition.Duel, SpeechTrigger.Retreat), new[] { "다음엔 끝낸다", "잠시 물러선다", "숨 고른다" } },
            { (BattleDisposition.Duel, SpeechTrigger.Return), new[] { "다시 겨룬다", "끝을 본다", "승부다!" } },

            // 보호 우선 — 단호하게 챙긴다.
            { (BattleDisposition.Protect, SpeechTrigger.Protect), new[] { "손대지 마라!", "내 뒤로 와라", "내가 막는다" } },
            { (BattleDisposition.Protect, SpeechTrigger.Guard), new[] { "곁은 지킨다", "내가 붙는다", "옆에 있겠다" } },
            { (BattleDisposition.Protect, SpeechTrigger.Counter), new[] { "물러서라!", "막는다!", "비켜라!" } },
            { (BattleDisposition.Protect, SpeechTrigger.Retreat), new[] { "잠시 물러선다", "한 발 뺀다", "금방 온다" } },

            // 후방 유지 — 차분하게, 거리를 말한다.
            { (BattleDisposition.Rearguard, SpeechTrigger.Rear), new[] { "뒤는 맡겨…", "간격 유지…", "지켜본다…" } },
            { (BattleDisposition.Rearguard, SpeechTrigger.Counter), new[] { "가까이 왔군!", "여기까지다!", "붙었군!" } },
            { (BattleDisposition.Rearguard, SpeechTrigger.Retreat), new[] { "간격을 벌린다", "거리 둔다", "뒤로 뺀다" } },
            { (BattleDisposition.Rearguard, SpeechTrigger.Return), new[] { "다시 맡는다", "뒤는 내가", "돌아왔다" } },

            // 라인 고수 — 단단하게(«~는다»).
            { (BattleDisposition.HoldLine, SpeechTrigger.Hold), new[] { "선을 지킨다", "자리를 지킨다", "여기서 막는다" } },
            { (BattleDisposition.HoldLine, SpeechTrigger.Help), new[] { "옆을 돕는다!", "거든다!", "같이 막는다!" } },
            { (BattleDisposition.HoldLine, SpeechTrigger.Counter), new[] { "넘보지 마라!", "선 넘었다!", "여기까지다!" } },
            { (BattleDisposition.HoldLine, SpeechTrigger.Retreat), new[] { "선을 물린다", "한 발 물린다", "잠시 뺀다" } },
            { (BattleDisposition.HoldLine, SpeechTrigger.Return), new[] { "선에 선다", "다시 선다", "선은 그대로다" } },

            // 제 계기만 말투가 있는 성향.
            { (BattleDisposition.Evasive, SpeechTrigger.Retreat), new[] { "위험해, 빠진다", "무리 말자…", "일단 빠지자" } },
            { (BattleDisposition.Pursuit, SpeechTrigger.Chase), new[] { "안 놓친다!", "도망 못 간다!", "끝까지 간다!" } },
            { (BattleDisposition.Breakthrough, SpeechTrigger.Backline), new[] { "뚫고 간다", "뒷줄로 간다", "한가운데로" } },
        };

        /// <summary>그 성향 · 계기의 문구 세 벌(말투가 따로 없으면 기본 말투). 계기가 None 이면 빈 목록.</summary>
        public static IReadOnlyList<string> Lines(BattleDisposition disposition, SpeechTrigger trigger)
        {
            if (ToneLines.TryGetValue((disposition, trigger), out var tone))
                return tone;

            return DefaultLines.TryGetValue(trigger, out var lines) ? lines : System.Array.Empty<string>();
        }

        /// <summary>계기의 꼴: 쫓기 · 결투 · 반격 · 돕기 · 함께 치기 = 외침 · 뒤에 섬 · 몰린 곳을 피함 = 속말 · 나머지 = 보통.</summary>
        public static SpeechForm FormOf(SpeechTrigger trigger)
        {
            switch (trigger)
            {
                case SpeechTrigger.Duel:
                case SpeechTrigger.Counter:
                case SpeechTrigger.Help:
                case SpeechTrigger.Chase:
                case SpeechTrigger.Together:
                    return SpeechForm.Shout;
                case SpeechTrigger.Rear:
                case SpeechTrigger.Wary:
                    return SpeechForm.Whisper;
                default:
                    return SpeechForm.Normal;
            }
        }

        /// <summary>
        /// 세기(동시에 둘을 넘으면 낮은 쪽을 버린다 — «판단이 읽히게 한 장» 2-3 «우리 기사가 위험할 때의 말 > 판단 바뀜»):
        /// 물러섬 3 · 외침 2 · 보통 1 · 속말 0. 몰린 곳을 피함은 속말이지만 한 판에 한 번쯤이라 외침만큼 센 것으로 친다 ⚑.
        /// </summary>
        public static int PriorityOf(SpeechTrigger trigger)
        {
            if (trigger == SpeechTrigger.Retreat)
                return 3;
            if (trigger == SpeechTrigger.Wary)
                return 2;

            switch (FormOf(trigger))
            {
                case SpeechForm.Shout: return 2;
                case SpeechForm.Whisper: return 0;
                default: return 1;
            }
        }

        /// <summary>같은 기사가 방금 말했어도 끼어드는 계기 ⚑: 물러섬(위험한 순간) · 몰린 곳을 피함(대부분 첫마디 바로 뒤라, 기다리면 보이지 않는다).</summary>
        public static bool CutsIn(SpeechTrigger trigger)
        {
            return trigger == SpeechTrigger.Retreat || trigger == SpeechTrigger.Wary;
        }

        /// <summary>
        /// Intent 이벤트의 이유 → 계기. 가장 가까운 표적(까닭이 없음 — 유연형 방침으로 동료가 치는 적에 붙은 것이면 «함께») · 물러섬(RetreatStart 가 따로 옴) · 원거리(유니티에 없음)는 말하지 않는다.
        /// 자리 지킴은 후방 유지면 «뒤에 섬»으로 읽는다(라인 고수의 칸 · 후방 유지의 뒤 모두 같은 이유 Hold 로 온다).
        /// </summary>
        /// <param name="joinsTeammate">유연형 방침의 기사가 동료가 이미 노리는 적으로 갔다.</param>
        public static SpeechTrigger TriggerOf(IntentReason reason, BattleDisposition disposition, bool joinsTeammate = false)
        {
            switch (reason)
            {
                case IntentReason.Nearest: return joinsTeammate ? SpeechTrigger.Together : SpeechTrigger.None;
                case IntentReason.Weakest: return SpeechTrigger.Weakest;
                case IntentReason.Backline: return SpeechTrigger.Backline;
                case IntentReason.Duel: return SpeechTrigger.Duel;
                case IntentReason.Cluster: return SpeechTrigger.Cluster;
                case IntentReason.Protect: return SpeechTrigger.Protect;
                case IntentReason.Guard: return SpeechTrigger.Guard;
                case IntentReason.Counter: return SpeechTrigger.Counter;
                case IntentReason.Help: return SpeechTrigger.Help;
                case IntentReason.Fleeing: return SpeechTrigger.Chase;
                case IntentReason.Together: return SpeechTrigger.Together;
                case IntentReason.Wary: return SpeechTrigger.Wary;
                case IntentReason.Hold: return disposition == BattleDisposition.Rearguard ? SpeechTrigger.Rear : SpeechTrigger.Hold;
                default: return SpeechTrigger.None;
            }
        }
    }
}
