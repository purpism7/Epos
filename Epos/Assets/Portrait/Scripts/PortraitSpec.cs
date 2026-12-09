// 초상화 한 장을 정하는 값들(인물의 생김새 + 지금의 표정)과 공용 표정 표.
// 규칙의 정본 = Docs/30_캐릭터DB/05_초상화-얹는-규칙-한장.md · 까닭과 이력 = 00_아트-뼈대.md 3절. 수치는 ⚑.
using System.Collections.Generic;

namespace Epos.Portrait
{
    public sealed class PortraitSpec
    {
        public string Front, Side, Back, Tie;            // 앞머리 · 옆머리 · 뒷머리 · 묶음 갈래의 이름(null = 없음)
        public string SideWhich = "양쪽";                 // 양쪽 · 왼쪽만 · 오른쪽만
        public string Top = "기준";                       // 윗머리 갈래
        public int[] HairColor;                          // 머리색(null = 기준 검은 머리)
        public string Expression = "기쁨1";               // 표정의 이름(null = 평소 얼굴)
        public string Eye;                               // 눈매 갈래(null = 기준)
        public bool Clothes = true;
        public int[] TeamColor = { 60, 110, 220 };
        public int[] Background = { 128, 128, 128 };
        public double[] Skin = { 1, 1, 1 };              // 기준 피부색에 곱하는 값 셋
        public double MouthFollow = 0.5;                 // 입이 피부색을 따르는 몫
        public double[] SkinLine = { 0.45, 1.4 };        // 얼굴 · 귀 · 몸 겉선 = 피부색의 (밝기 ×, 채도 ×)
        public double[] EyeLine = { 0.3, 1.5 };          // 눈매 선
        public double[] ClothLine = { 0.45, 1.3 };       // 옷 선 = 옆 옷 색의 (밝기 ×, 채도 ×)
        public string Iris, Pupil, Pattern, Glint;       // 눈동자 색 이름 · 동공 · 문양 · 반사광 갈래(null = 기준)
        public string Nose, Mouth, Brow;                 // 코 · 입 생김새(평소 얼굴에서만) · 눈썹 갈래
        public double BrowAngle; public int BrowX, BrowY; // 눈썹 맞춤(범위 안 — 넘으면 끝값)
    }

    public sealed class Expr
    {
        public double BrowAngle; public int BrowX, BrowY;
        public string Eye;                               // null = 인물의 뜬 눈 · 웃음 · 기운웃음 · 내림 · 꺾쇠 · 동그란흰눈 · 눌림 · 흰눈
        public string Mouth;
        public bool Tears, Blush, Wink, Frown;
        public string InEye;                             // 눈동자 속 덧그림(반짝 · 하트)
        public double Pupil = 1;                         // 작아진 눈동자의 배율
        public string Tint;                              // 안색(질림 · 화난기색)
    }

    public static class PortraitExpressions
    {
        public static readonly string[] Names;
        public static readonly Dictionary<string, Expr> Table = new Dictionary<string, Expr>();

        private static void Add(List<string> names, string name, double angle, int x, int y, string eye, string mouth,
            bool tears = false, bool blush = false, bool wink = false, bool frown = false, string inEye = null, double pupil = 1, string tint = null)
        {
            names.Add(name);
            Table[name] = new Expr { BrowAngle = angle, BrowX = x, BrowY = y, Eye = eye, Mouth = mouth, Tears = tears, Blush = blush, Wink = wink, Frown = frown, InEye = inEye, Pupil = pupil, Tint = tint };
        }

        static PortraitExpressions()
        {
            var n = new List<string>();
            Add(n, "기쁨1", 0, 0, -4, null, "미소");
            Add(n, "기쁨2", 0, 0, -4, null, "벌린미소");
            Add(n, "기쁨3", 0, 0, -4, null, "이보인미소");
            Add(n, "기쁨4", 0, 0, -4, "웃음", "벌린미소");
            Add(n, "기쁨5", 0, 0, -4, "웃음", "고양이미소");
            Add(n, "슬픔1", -2, 0, 0, null, "삐죽");
            Add(n, "슬픔2", -22, 0, -6, null, "작게벌린");
            Add(n, "슬픔3", -22, 0, -6, null, "떨리는이");
            Add(n, "슬픔4", -22, 0, -2, "내림", "삐죽");
            Add(n, "슬픔5", -22, 0, -6, null, "삐죽", tears: true);
            Add(n, "슬픔6", -22, 0, -6, null, "우는입", tears: true);
            Add(n, "슬픔7", -22, 0, -2, "웃음", "작게벌린", tears: true);
            Add(n, "즐거움1", 0, 0, -2, "눌림", "고양이미소");
            Add(n, "즐거움2", 0, 0, -2, "눌림", "이보인미소");
            Add(n, "즐거움3", 0, 0, -4, null, "벌린미소", blush: true);
            Add(n, "즐거움4", 0, 0, -4, "기운웃음", "벌린미소", blush: true);
            Add(n, "즐거움5", 0, 0, -4, "꺾쇠", "이보인미소");
            Add(n, "즐거움6", 0, 0, -4, null, "벌린미소", inEye: "반짝");
            Add(n, "즐거움7", -14, 0, -5, null, "벌린미소", blush: true, inEye: "하트");
            Add(n, "그밖1", 0, 0, 0, "내림", "오", blush: true);
            Add(n, "그밖2", 0, 0, -3, "웃음", "작은미소", wink: true);
            Add(n, "그밖3", 8, -3, 4, "웃음", "혀내민", wink: true, frown: true);
            Add(n, "그밖4", -10, 0, -4, "동그란흰눈", "물결벌린");
            Add(n, "그밖5", 9, -4, 6, "동그란흰눈", "세모", frown: true);
            Add(n, "그밖6", 0, 0, -6, null, "작게벌린", pupil: 0.74);
            Add(n, "그밖7", 0, 0, -8, null, "외침", pupil: 0.6);
            Add(n, "덧1", 0, 0, 0, null, "작은미소", blush: true);
            Add(n, "덧2", 0, 0, 0, null, "작은미소", tears: true);
            Add(n, "덧3", 0, 0, 0, null, "작은미소", tint: "질림");
            Add(n, "덧4", 0, 0, 0, null, "작은미소", tint: "화난기색");
            Add(n, "덧5", 0, 0, 0, null, "작은미소", inEye: "반짝");
            Add(n, "덧6", 0, 0, 0, null, "작은미소", inEye: "하트");
            Add(n, "화남1", 3, 0, 2, null, "작게벌린");
            Add(n, "화남2", 10, -4, 8, null, "물결삐죽", frown: true);
            Add(n, "화남3", 10, -4, 8, null, "앙다문이", frown: true);
            Add(n, "화남4", 10, -4, 8, null, "외침", frown: true);
            Add(n, "화남5", 9, -4, 12, "눌림", "삐죽", frown: true);
            Add(n, "화남6", 9, -4, 12, "눌림", "앙다문이", frown: true);
            Add(n, "화남7", 9, -4, 12, "흰눈", "일그러진이", frown: true);
            Names = n.ToArray();
        }
    }

    /// <summary>시험 · 견줌에 쓰는 본보기 인물(값은 ⚑ — 팀장이 시험용으로 고른 것).</summary>
    public static class PortraitPresets
    {
        public static readonly string[] Names = { "가", "나", "다", "라" };
        public static PortraitSpec Make(string name)
        {
            switch (name)
            {
                case "나": return new PortraitSpec { Front = "삐죽", Side = "귀옆짧은깃", Back = "짧은단발", HairColor = new[] { 222, 150, 104 }, Skin = new[] { .76, .6, .5 }, Iris = "초록", Eye = "올라간눈", Brow = "굵은", TeamColor = new[] { 70, 170, 90 } };
                case "다": return new PortraitSpec { Top = "올백둥근", Side = "땋은가닥", Tie = "고리매듭", HairColor = new[] { 236, 228, 214 }, Skin = new[] { .56, .42, .36 }, Iris = "금빛", Eye = "반쯤감긴눈", Brow = "처진", TeamColor = new[] { 210, 60, 60 } };
                case "라": return new PortraitSpec { Front = "가운데가르마", Side = "곧은가닥", SideWhich = "왼쪽만", Back = "곧은단발", Eye = "실눈", Brow = "높은아치", BrowAngle = 8, BrowX = 5, BrowY = -10, Nose = "작은빛", Iris = "보라", Pupil = "고리", Pattern = "빛살", Glint = "두점", Skin = new[] { 1, .94, .9 }, TeamColor = new[] { 230, 190, 60 } };
                default: return new PortraitSpec { Front = "일자", Side = "히메컷", Back = "긴생머리", HairColor = new[] { 60, 52, 70 } };
            }
        }
    }
}
