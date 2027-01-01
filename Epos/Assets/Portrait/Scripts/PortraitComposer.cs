// 초상화 한 장을 파츠와 값으로 얹는다 — 바깥 시험 폴더의 얹는 도구(파이썬)를 그대로 옮긴 것.
// 차례: 뒷머리 → 묶음 → 귀 · 얼굴 · 몸(볼터치 · 코 · 입 · 눈 · 눈썹) → 옷 → 윗머리 → 머리통 겉선 메움 → 옆머리 → 앞머리 → 2칸 격자 맞춤.
// 선에 검정을 쓰지 않는다(머리 = 머리색에서 · 얼굴 · 눈매 = 피부색에서 · 옷 = 옆 옷 색에서). 규칙 = Docs/30_캐릭터DB/05_초상화-얹는-규칙-한장.md · 수치는 ⚑.
// 유니티에 기대지 않는 순수 C#. 판 = 1254 × 1254, 결과 = 626 × 626(2칸 격자의 한 칸이 한 점).
using System;
using System.Collections.Generic;

namespace Epos.Portrait
{
    public sealed class PortraitComposer
    {
        public const int S = 1254, N = 626, Half = S / 2;
        private const int CX = 772, CY = 768;                 // 오른쪽 눈동자의 가운데
        private static readonly int[] SkinBase = { 252, 220, 204 };
        private static readonly string[] IrisOrder = { "홍채", "그라데이션", "문양", "테두리", "동공", "반사광", "하이라이트-큰", "하이라이트-작은" };

        private readonly PartStore store;
        private PortraitSpec spec;
        private Dictionary<string, Img> parts;                // 한 장을 얹는 동안만 쓰는 읽기 전용 파츠
        private Dictionary<string, int[]> hair;
        private Dictionary<string, int[]> eyeCol;
        // 표정이 정하는 것들
        private Expr expr;
        private string closedKey, mouthKey, inEyeKey, noseKey, browKey;
        private List<string> extraKeys, eyeExtraKeys;
        private bool wink, closedLid, whiteEye;
        private double pupilScale; private double? pressed;
        private int[] faceTint; private int faceTintY;
        private int[] eyeLine, browColor;
        private Img browImage; private double[] eyePlace;
        // 표정이 바뀌어도 그대로인 층은 한 번 얹어 두고 다시 쓴다(갈래마다 마지막 한 벌만 — 값이 바뀌면 그 층만 새로 얹는다). 결과 그림은 두지 않을 때와 같다.
        private string underKey, clothKey, topKey, sideKey, frontKey, faceKey, eyeKey;
        private Img underImg, clothImg, teamImg, topImg, sideLeft, sideRight, frontImg, faceImg, eyeImg;
        private bool[] topAlpha, faceLight, eyeSeen; private int eyeDy;
        private static double[] baseTriangle;
        // 판 크기(S × S)의 그림은 한 장에 6MB 라, 얹을 때마다 새로 만들면 메모리 청소가 잦아 게임이 멈칫한다 — 다 쓴 것을 모아 두고 다시 쓴다.
        // 빌린 것은 Return 으로 먼저 돌려주거나, 한 장을 다 얹으면 얹어 둔 층만 빼고 모두 돌아온다.
        private readonly Stack<Img> freeImgs = new Stack<Img>();
        private readonly List<Img> lentImgs = new List<Img>();
        private readonly Stack<bool[]> freeMasks = new Stack<bool[]>();
        private readonly List<bool[]> lentMasks = new List<bool[]>();

        public PortraitComposer(PartStore store) { this.store = store; }

        /// <summary>초상화 한 장 → 626 × 626 그림(줄은 위에서 아래로 · 불투명).</summary>
        public Img Compose(PortraitSpec s)
        {
            spec = s; parts = new Dictionary<string, Img>(); browImage = null; eyePlace = null;
            hair = HairColors(s.HairColor);
            string hk = Key(hair["바탕"]) + Key(hair["결"]) + Key(hair["광택"]) + Key(hair["외곽선"]);
            string k = Key(s.Background) + s.Back + "|" + s.Tie + "|" + hk;
            if (k != underKey)          // 바탕 + 뒷머리 + 묶음
            {
                underKey = null; Drop(ref underImg);
                var u = Rent(S, S);
                for (int i = 0; i < S * S; i++) { u.D[i * 4] = (byte)s.Background[0]; u.D[i * 4 + 1] = (byte)s.Background[1]; u.D[i * 4 + 2] = (byte)s.Background[2]; u.D[i * 4 + 3] = 255; }
                Img g;
                if ((g = HairLayer("뒤", s.Back)) != null) OverTemp(u, g);
                if ((g = HairLayer("묶음", s.Tie)) != null) OverTemp(u, g);
                underImg = u; underKey = k;
            }
            Img o = Copy(underImg);
            SetExpression();
            Img face = Face(); Over(o, face);
            if (s.Clothes) Clothes(o);
            k = s.Top + "|" + hk;
            if (k != topKey) { topKey = null; Drop(ref topImg); Drop(ref topAlpha); topImg = HairLayer("윗", s.Top); topAlpha = topImg != null ? Alpha(topImg) : null; topKey = k; }
            if (topImg != null)
            {
                Over(o, topImg); bool[] ta = topAlpha; byte[] fd = face.D;
                int[] c = hair["외곽선"];          // 윗머리 밖으로 나온 맨머리 테두리를 머리 외곽선 색으로 덮는다
                for (int y = 0; y < 560; y++)
                    for (int x = 0; x < S; x++)
                    {
                        int i = y * S + x;
                        if (fd[i * 4 + 3] == 0 || ta[i]) continue;
                        bool near = fd[(Wrap(y - 8) * S + x) * 4 + 3] == 0 || fd[(Wrap(y + 8) * S + x) * 4 + 3] == 0 || fd[(y * S + Wrap(x - 8)) * 4 + 3] == 0 || fd[(y * S + Wrap(x + 8)) * 4 + 3] == 0;
                        if (near) { o.D[i * 4] = (byte)c[0]; o.D[i * 4 + 1] = (byte)c[1]; o.D[i * 4 + 2] = (byte)c[2]; o.D[i * 4 + 3] = 255; }
                    }
            }
            k = s.Side + "|" + hk;
            if (k != sideKey)
            {
                sideKey = null; Drop(ref sideLeft); Drop(ref sideRight);
                Img g = HairLayer("옆", s.Side);
                if (g != null)
                {
                    long r = 0, l = 0;
                    for (int y = 0; y < S; y++) for (int x = 0; x < S; x++) { int a = g.D[(y * S + x) * 4 + 3]; if (x >= 627) r += a; else l += a; }
                    Img flipped = FlipX(g); sideLeft = r >= l ? flipped : g; sideRight = r >= l ? g : flipped;
                }
                sideKey = k;
            }
            if (sideLeft != null)
            {
                if (s.SideWhich == "양쪽" || s.SideWhich == "왼쪽만") Over(o, sideLeft);
                if (s.SideWhich == "양쪽" || s.SideWhich == "오른쪽만") Over(o, sideRight);
            }
            k = s.Front + "|" + hk;
            if (k != frontKey) { frontKey = null; Drop(ref frontImg); frontImg = HairLayer("앞", s.Front); frontKey = k; }
            if (frontImg != null) Over(o, frontImg);
            parts = null; browImage = null;
            Img result = Snap(o); ReturnAll();
            return result;
        }

        /// <summary>얹어 둔 층을 모두 버린다(메모리를 돌려받을 때).</summary>
        public void ClearCache()
        {
            underKey = clothKey = topKey = sideKey = frontKey = faceKey = eyeKey = null;
            underImg = clothImg = teamImg = topImg = sideLeft = sideRight = frontImg = faceImg = eyeImg = null; topAlpha = faceLight = eyeSeen = null;
            freeImgs.Clear(); lentImgs.Clear(); freeMasks.Clear(); lentMasks.Clear();
        }

        // ───────── 큰 그림 돌려 쓰기 ─────────
        private Img Rent(int w, int h) { return Rent(w, h, true); }
        private Img Rent(int w, int h, bool clear)
        {
            if (w != S || h != S) return new Img(w, h);
            Img o;
            if (freeImgs.Count == 0) o = new Img(S, S);
            else { o = freeImgs.Pop(); if (clear) Array.Clear(o.D, 0, o.D.Length); }
            lentImgs.Add(o); return o;
        }
        private Img Copy(Img a) { Img o = Rent(a.W, a.H, false); Buffer.BlockCopy(a.D, 0, o.D, 0, a.D.Length); return o; }
        private bool[] RentMask(int length)
        {
            if (length != S * S) return new bool[length];
            bool[] m;
            if (freeMasks.Count == 0) m = new bool[length];
            else { m = freeMasks.Pop(); Array.Clear(m, 0, m.Length); }
            lentMasks.Add(m); return m;
        }
        /// <summary>다 쓴 그림을 먼저 돌려준다. 파츠(이 한 장을 얹는 동안 다시 읽는다)와 빌리지 않은 것은 그대로 둔다.</summary>
        private void Return(Img a) { if (!parts.ContainsValue(a) && lentImgs.Remove(a)) freeImgs.Push(a); }
        private void Return(bool[] m) { if (lentMasks.Remove(m)) freeMasks.Push(m); }
        /// <summary>새로 얹을 층의 옛 그림을 돌려준다(두 벌을 함께 들지 않게).</summary>
        private void Drop(ref Img a) { Return(a); a = null; }
        private void Drop(ref bool[] m) { Return(m); m = null; }
        /// <summary>얹어 두는 층에만 쓰는 파츠 — 그 층을 얹고 나면 이 한 장에서 다시 읽지 않는다.</summary>
        private void ReturnPart(string key) { Img p; if (parts.TryGetValue(key, out p)) { parts.Remove(key); Return(p); } }
        private void ReturnAll()
        {
            for (int i = lentImgs.Count - 1; i >= 0; i--)
            {
                Img a = lentImgs[i];
                if (a == underImg || a == clothImg || a == teamImg || a == topImg || a == sideLeft || a == sideRight || a == frontImg || a == faceImg || a == eyeImg) continue;
                lentImgs.RemoveAt(i); freeImgs.Push(a);
            }
            for (int i = lentMasks.Count - 1; i >= 0; i--)
            {
                bool[] m = lentMasks[i];
                if (m == topAlpha || m == faceLight || m == eyeSeen) continue;
                lentMasks.RemoveAt(i); freeMasks.Push(m);
            }
        }

        private static string Key(int[] c) { return c == null ? "-;" : string.Join(",", c) + ";"; }
        private static string Key(double[] c) { if (c == null) return "-;"; var b = new System.Text.StringBuilder(); foreach (double v in c) b.Append(v.ToString("R", System.Globalization.CultureInfo.InvariantCulture)).Append(','); return b.Append(';').ToString(); }

        // ───────── 머리 ─────────
        private static Dictionary<string, int[]> HairColors(int[] b)
        {
            var d = new Dictionary<string, int[]> { { "바탕", new[] { 52, 40, 62 } }, { "결", new[] { 36, 26, 44 } }, { "광택", new[] { 112, 98, 126 } }, { "외곽선", new[] { 31, 24, 37 } } };
            if (b == null) return d;
            double h, s, v; RgbToHsv(b[0] / 255.0, b[1] / 255.0, b[2] / 255.0, out h, out s, out v);
            d["바탕"] = new[] { b[0], b[1], b[2] };
            d["결"] = HsvInt(h, Math.Min(s * 1.12, 1), Math.Min(v * .82, 1));
            d["외곽선"] = HsvInt(h, Math.Min(s * 1.2, 1), Math.Min(v * .6, 1));
            d["광택"] = HsvInt(h, Math.Min(s * .55, 1), Math.Min(v + (1 - v) * .5, 1));
            return d;
        }

        private Img HairLayer(string kind, string name)
        {
            if (name == null) return null;
            string p = "머리/" + kind + "/" + name + "/";
            int[][] P = { hair["외곽선"], hair["결"], hair["바탕"], hair["광택"] };
            if (store.Has(p + "받은색"))        // 받은 명암은 두고 칸마다 네 색 가운데 가장 가까운 것으로 바꾼다
            {
                int[][] A = { new[] { 14, 8, 20 }, new[] { 36, 26, 44 }, new[] { 52, 40, 62 }, new[] { 112, 98, 126 } };
                Img o = store.Load(p + "받은색", Rent);
                for (int i = 0; i < S * S; i++)
                {
                    if (o.D[i * 4 + 3] == 0) continue;
                    int best = 0, bd = int.MaxValue;
                    for (int k = 0; k < 4; k++)
                    {
                        int dr = o.D[i * 4] - A[k][0], dg = o.D[i * 4 + 1] - A[k][1], db = o.D[i * 4 + 2] - A[k][2], dd = dr * dr + dg * dg + db * db;
                        if (dd < bd) { bd = dd; best = k; }
                    }
                    o.D[i * 4] = (byte)P[best][0]; o.D[i * 4 + 1] = (byte)P[best][1]; o.D[i * 4 + 2] = (byte)P[best][2];
                }
                return o;
            }
            if (!store.Has(p + "바탕")) throw new KeyNotFoundException(kind + "머리 «" + name + "»이 없다");
            bool[] m = LoadAlpha(p + "바탕"); var r = Rent(S, S);
            Paint(r, m, null, hair["바탕"]);
            foreach (string k in new[] { "결", "광택" })
                if (store.Has(p + k)) { bool[] also = LoadAlpha(p + k); Paint(r, also, m, hair[k]); Return(also); }
            bool[] line;
            if (store.Has(p + "외곽선")) line = LoadAlpha(p + "외곽선");
            else
            {
                line = RentMask(S * S);
                for (int y = 0; y < S; y++)
                    for (int x = 0; x < S; x++)
                    {
                        int i = y * S + x;
                        line[i] = m[i] && !(m[Wrap(y - 10) * S + x] && m[Wrap(y + 10) * S + x] && m[y * S + Wrap(x - 10)] && m[y * S + Wrap(x + 10)]);
                    }
            }
            Paint(r, line, null, hair["외곽선"]); Return(line); Return(m);
            return r;
        }

        // ───────── 표정 ─────────
        private void SetExpression()
        {
            PortraitSpec s = spec;
            expr = null; closedKey = null; inEyeKey = null; extraKeys = new List<string>(); eyeExtraKeys = new List<string>();
            wink = false; closedLid = true; whiteEye = false; pupilScale = 1; pressed = null; faceTint = null;
            noseKey = s.Nose != null ? "코/" + s.Nose : null;
            browKey = s.Brow != null ? "눈썹/" + s.Brow : null;
            foreach (string k in new[] { noseKey, browKey }) if (k != null && !store.Has(k)) throw new KeyNotFoundException("없는 갈래: " + k);
            if (s.Eye != null && !store.HasEye(s.Eye)) throw new KeyNotFoundException("없는 눈매: " + s.Eye);
            if (s.Expression == null)
            {
                mouthKey = s.Mouth != null ? "입/" + s.Mouth : null;
                if (mouthKey != null && !store.Has(mouthKey)) throw new KeyNotFoundException("없는 갈래: " + mouthKey);
            }
            else
            {
                if (s.Mouth != null) throw new ArgumentException("입 생김새는 평소 얼굴(표정 없음)에서만 쓴다 — 표정의 입은 공용 입으로 통째 바뀐다");
                if (!PortraitExpressions.Table.TryGetValue(s.Expression, out expr)) throw new KeyNotFoundException("없는 표정: " + s.Expression);
                Expr e = expr;
                if (e.Eye == "웃음" || e.Eye == "기운웃음" || e.Eye == "내림" || e.Eye == "꺾쇠" || e.Eye == "동그란흰눈") closedKey = "표정/감은눈-" + e.Eye;
                mouthKey = "표정/입-" + e.Mouth;
                if (e.Blush) extraKeys.Add("표정/덧-홍조");
                if (e.Frown) extraKeys.Add("표정/덧-미간");
                if (e.Tears) extraKeys.Add("표정/덧-눈물방울");
                if (e.Tears) eyeExtraKeys.Add("표정/덧-눈물" + (e.Eye == "웃음" || e.Eye == "내림" ? "-" + e.Eye : ""));
                if (e.InEye != null) inEyeKey = "표정/덧-" + e.InEye;
                wink = e.Wink; closedLid = e.Eye != "동그란흰눈"; pupilScale = e.Pupil;
                if (e.Tint == "질림") { faceTint = new[] { 172, 184, 235 }; faceTintY = 846; }
                else if (e.Tint == "화난기색") { faceTint = new[] { 229, 208, 208 }; faceTintY = 846; }
                if (e.Eye == "눌림" || e.Eye == "흰눈") pressed = 0.20;
                whiteEye = e.Eye == "흰눈";
            }
            eyeLine = null;
            if (s.EyeLine != null) eyeLine = SkinTone(s.EyeLine);
            int[] b = hair["바탕"];
            browColor = new[] { PyRound(b[0] * 0.72), PyRound(b[1] * 0.72), PyRound(b[2] * 0.72) };
            // 눈 색 한 벌
            eyeCol = new Dictionary<string, int[]> {
                { "공막", new[] { 255, 255, 255 } }, { "홍채", new[] { 40, 76, 177 } }, { "그라데이션A", new[] { 21, 34, 98 } }, { "그라데이션B", new[] { 125, 201, 251 } }, { "테두리", new[] { 16, 24, 78 } },
                { "동공", new[] { 12, 16, 50 } }, { "문양", new[] { 72, 131, 220 } }, { "상단그림자", new[] { 16, 24, 84, 150 } }, { "반사광", new[] { 151, 232, 253 } },
                { "하이라이트-큰", new[] { 255, 255, 255 } }, { "하이라이트-작은", new[] { 255, 255, 255 } } };
            if (s.Iris != null && s.Iris != "파랑")
            {
                double[] p = IrisTable(s.Iris);
                foreach (string k in new[] { "홍채", "그라데이션A", "그라데이션B", "테두리", "동공", "문양", "상단그림자", "반사광" }) eyeCol[k] = IrisOne(eyeCol[k], p);
            }
            double[] sk = { SkinBase[0] * s.Skin[0], SkinBase[1] * s.Skin[1], SkinBase[2] * s.Skin[2] };
            eyeCol["눈두덩그림자"] = new[] { PyRound(sk[0] * 0.921), PyRound(sk[1] * 0.764), PyRound(sk[2] * 0.745), 170 };
            eyeCol["쌍꺼풀"] = new[] { PyRound(sk[0] * 0.667), PyRound(sk[1] * 0.436), PyRound(sk[2] * 0.461), 255 };
            if (faceTint != null)
                foreach (string k in new[] { "눈두덩그림자", "쌍꺼풀" })
                { int[] c = eyeCol[k]; eyeCol[k] = new[] { PyRound(c[0] * faceTint[0] / 255.0), PyRound(c[1] * faceTint[1] / 255.0), PyRound(c[2] * faceTint[2] / 255.0), c[3] }; }
        }

        /// <summary>피부색의 어두운 톤(밝기 ×, 채도 ×).</summary>
        private int[] SkinTone(double[] k)
        {
            double h, s, v;
            RgbToHsv(Math.Min(SkinBase[0] * spec.Skin[0], 255) / 255, Math.Min(SkinBase[1] * spec.Skin[1], 255) / 255, Math.Min(SkinBase[2] * spec.Skin[2], 255) / 255, out h, out s, out v);
            return HsvInt(h, Math.Min(s * k[1], 1), v * k[0]);
        }

        private static double[] IrisTable(string name)
        {
            switch (name)
            {
                case "하늘": return new[] { 200, 0.90, 1.10, 0.6 }; case "청록": return new[] { 176, 0.95, 0.98, 0.7 }; case "초록": return new[] { 136, 0.85, 0.92, 0.9 }; case "연두": return new[] { 88, 0.85, 1.00, 0.5 };
                case "금빛": return new[] { 44, 1.00, 1.00, -0.5 }; case "호박": return new[] { 26, 1.00, 1.00, -0.7 }; case "붉은": return new[] { 356, 0.95, 0.98, -0.8 }; case "분홍": return new[] { 334, 0.85, 1.08, -0.6 };
                case "보라": return new[] { 276, 0.85, 1.00, 0.8 }; case "갈색": return new[] { 22, 0.62, 0.72, -0.5 }; case "회색": return new[] { 220, 0.14, 1.05, 0.5 }; case "검정": return new[] { 240, 0.14, 0.40, 0.5 };
            }
            throw new KeyNotFoundException("없는 눈동자 색: " + name);
        }
        public static readonly string[] IrisNames = { "파랑", "하늘", "청록", "초록", "연두", "금빛", "호박", "붉은", "분홍", "보라", "갈색", "회색", "검정" };

        private static int[] IrisOne(int[] c, double[] p)      // 밝기의 차례는 두고 색상만 돌린다
        {
            double h, l, s; RgbToHls(c[0] / 255.0, c[1] / 255.0, c[2] / 255.0, out h, out l, out s);
            double d = Mod1(h - 222 / 360.0 + 0.5) - 0.5, r, g, b;
            HlsToRgb(Mod1(p[0] / 360 + d * p[3]), Math.Min(0.84, l * p[2]), Math.Min(1, s * p[1]), out r, out g, out b);
            return c.Length > 3 ? new[] { PyRound(r * 255), PyRound(g * 255), PyRound(b * 255), c[3] } : new[] { PyRound(r * 255), PyRound(g * 255), PyRound(b * 255) };
        }

        // ───────── 얼굴 ─────────
        private string F(string name) { string k = spec.Eye != null ? "눈/" + spec.Eye + "/" + name : null; return k != null && store.Has(k) ? k : "얼굴/" + name; }
        private Img Part(string key) { Img p; if (!parts.TryGetValue(key, out p)) { p = store.Load(key, Rent); parts[key] = p; } return p; }

        private Img Face()
        {
            double[] sk = spec.Skin;
            string fk = spec.Eye + "|" + noseKey + "|" + Key(sk) + Key(spec.SkinLine);
            if (fk != faceKey)          // 귀 · 얼굴형 · 볼터치 · 코 — 표정이 바뀌어도 그대로
            {
                faceKey = null; Drop(ref faceImg); Drop(ref faceLight);
                var f0 = Rent(S, S); var light = RentMask(S * S);
                int[] line = spec.SkinLine != null ? SkinTone(spec.SkinLine) : null;
                foreach (string f in new[] { "파츠-귀-맞춤", "파츠-얼굴형-기준" })
                {
                    Img src = Part(F(f)); Img g = Tint(src, sk);
                    for (int i = 0; i < S * S; i++)
                    {
                        if (src.D[i * 4 + 3] == 0) continue;
                        if (src.D[i * 4] + src.D[i * 4 + 1] + src.D[i * 4 + 2] > 300) light[i] = true;
                        else if (line != null) { g.D[i * 4] = (byte)line[0]; g.D[i * 4 + 1] = (byte)line[1]; g.D[i * 4 + 2] = (byte)line[2]; }
                    }
                    OverTemp(f0, g); ReturnPart(F(f));
                }
                Stain(f0, F("파츠-볼터치-밑바탕"), new[] { PyRound(250 * sk[0]), PyRound(198 * sk[1]), PyRound(182 * sk[2]) });
                Stain(f0, F("파츠-볼터치-빗금"), new[] { PyRound(246 * sk[0]), PyRound(164 * sk[1]), PyRound(150 * sk[2]) });
                string nose = noseKey ?? F("파츠-코-라디아");
                OverTemp(f0, Tint(Part(nose), sk)); ReturnPart(nose);
                faceImg = f0; faceLight = light; faceKey = fk;
            }
            Img o = Copy(faceImg);
            if (faceTint != null)        // 표정의 안색 — 곱으로 물들인다 · 눈 아래에서 단계로 옅어진다
            {
                bool[] m = faceLight;
                for (int y = 0; y < S; y++)
                {
                    double k = Math.Min(1, Math.Max(0, 1 - Math.Max(Math.Ceiling((y - faceTintY) / 12.0), 0) / 6));
                    if (k == 0) continue;
                    for (int x = 0; x < S; x++)
                    {
                        int i = y * S + x; if (!m[i]) continue;
                        for (int c = 0; c < 3; c++) o.D[i * 4 + c] = (byte)PyRound(o.D[i * 4 + c] * (1 - k * (1 - faceTint[c] / 255.0)));
                    }
                }
            }
            Img mouth = Part(mouthKey ?? F("파츠-입-라디아"));
            if (spec.MouthFollow != 0)   // 입도 피부색을 조금 따른다(이 · 입 안의 흰 점은 그대로)
            {
                                double[] mul = { 1 - spec.MouthFollow * (1 - sk[0]), 1 - spec.MouthFollow * (1 - sk[1]), 1 - spec.MouthFollow * (1 - sk[2]) };
                for (int i = 0; i < S * S; i++)
                {
                    if (mouth.D[i * 4 + 3] == 0) continue;
                    int r = mouth.D[i * 4], g = mouth.D[i * 4 + 1], b = mouth.D[i * 4 + 2];
                    if (Math.Min(r, Math.Min(g, b)) > 215) continue;
                    mouth.D[i * 4] = Clip(PyRound(r * mul[0])); mouth.D[i * 4 + 1] = Clip(PyRound(g * mul[1])); mouth.D[i * 4 + 2] = Clip(PyRound(b * mul[2]));
                }
            }
            Over(o, mouth);
            OverTemp(o, Eyes());
            return o;
        }

        private void Stain(Img o, string key, int[] c)      // 파츠의 꼴을 한 색으로 얹는다(얹어 두는 층에만 쓰는 파츠)
        {
            bool[] m = Alpha(Part(key)); OverTemp(o, Flat(m, c, 255)); Return(m); ReturnPart(key);
        }

        // ───────── 눈 ─────────
        private Img Line(Img im)       // 눈매의 검은 선 → 피부색의 어두운 톤(붉은 꼬리 · 눈동자는 그대로)
        {
            if (eyeLine == null) return im;
            Img q = Copy(im);
            for (int i = 0; i < q.W * q.H; i++)
            {
                int r = q.D[i * 4], g = q.D[i * 4 + 1], b = q.D[i * 4 + 2];
                if (q.D[i * 4 + 3] > 0 && r + g + b <= 150 && Math.Abs(r - b) < 30) { q.D[i * 4] = (byte)eyeLine[0]; q.D[i * 4 + 1] = (byte)eyeLine[1]; q.D[i * 4 + 2] = (byte)eyeLine[2]; }
            }
            return q;
        }

        private Img Iris(bool highlights)
        {
            Img baseImg = Part("눈동자층/홍채"); int w = baseImg.W, h = baseImg.H; bool[] bm = Alpha(baseImg);
            var o = new Img(w, h);
            foreach (string n in IrisOrder)
            {
                bool hl = n.StartsWith("하이라이트", StringComparison.Ordinal);
                if (hl != highlights) continue;
                if ((n == "동공" && spec.Pupil == "없음") || (n == "문양" && spec.Pattern == "없음")) continue;
                var l = new Img(w, h);
                if (n == "그라데이션")
                {
                    int[] a = eyeCol["그라데이션A"], b = eyeCol["그라데이션B"];
                    for (int y = 0; y < h; y++)
                    {
                        double t = Math.Min(1, Math.Max(0, (y / 12 * 12) / (double)Math.Max(1, h - 12)));
                        for (int x = 0; x < w; x++)
                        {
                            int i = (y * w + x) * 4;
                            for (int c = 0; c < 3; c++) l.D[i + c] = (byte)(a[c] * (1 - t) + b[c] * t);
                            l.D[i + 3] = (byte)(bm[y * w + x] ? 215 : 0);
                        }
                    }
                }
                else
                {
                    string file = n == "동공" ? (spec.Pupil != null ? "동공-" + spec.Pupil : "동공") : n == "문양" ? (spec.Pattern != null ? "문양-" + spec.Pattern : "문양") : n == "반사광" ? (spec.Glint != null ? "반사광-" + spec.Glint : "반사광") : n;
                    Img src = Part("눈동자층/" + file); int[] c = eyeCol[n]; int alpha = c.Length > 3 ? c[3] : 255;
                    for (int i = 0; i < w * h; i++)
                    { l.D[i * 4] = (byte)c[0]; l.D[i * 4 + 1] = (byte)c[1]; l.D[i * 4 + 2] = (byte)c[2]; l.D[i * 4 + 3] = (byte)(src.D[i * 4 + 3] > 0 ? alpha : 0); }
                }
                if (hl)                                         // 하이라이트 층만 따로 옮긴다
                {
                    int mx = n == "하이라이트-큰" ? 0 : 8, my = n == "하이라이트-큰" ? 7 : -6; var r = new Img(w, h);
                    for (int y = 0; y < h; y++)
                        for (int x = 0; x < w; x++)
                        {
                            int si = ((((y - my) % h + h) % h) * w + ((x - mx) % w + w) % w) * 4, di = (y * w + x) * 4;
                            r.D[di] = l.D[si]; r.D[di + 1] = l.D[si + 1]; r.D[di + 2] = l.D[si + 2]; r.D[di + 3] = bm[y * w + x] ? l.D[si + 3] : (byte)0;
                        }
                    l = r;
                }
                Over(o, l);
            }
            return o;
        }

        private Img Eyes()
        {
            bool[] op = Alpha(Part(F("파츠-눈안-틀"))); EyeValues v = store.Eye(spec.Eye); var none = RentMask(S * S);
            Img closed = null;
            if (closedKey != null)
            {
                var o = Rent(S, S); var under = Rent(S, S);
                if (closedLid) { Lid(under, true, false, none, 0, 0); InnerOnly(under); Lid(o, false, true, none, 0, 34); InnerOnly(o); }
                OverTemp(o, Line(Part(closedKey))); o = Shift(o, EyePlace(v)); OverTemp(under, o); o = under;
                if (!wink) return Brow(o, v);
                closed = o;
            }
            int dy, dx = 0; Img res; bool[] seen;
            string ek = spec.Eye + "|" + spec.Iris + "|" + spec.Pupil + "|" + spec.Pattern + "|" + spec.Glint + "|" + pupilScale.ToString("R", System.Globalization.CultureInfo.InvariantCulture) + "|" + whiteEye + "|" + Key(spec.Skin);
            if (ek != eyeKey)           // 흰자 · 눈동자 · 상단 그림자 · 하이라이트 — 눈동자 크기가 같은 표정끼리는 그대로
            {
                eyeKey = null; Drop(ref eyeImg); Drop(ref eyeSeen);
                res = Rent(S, S); int[] white = eyeCol["공막"];
                for (int i = 0; i < S * S; i++) { res.D[i * 4] = (byte)white[0]; res.D[i * 4 + 1] = (byte)white[1]; res.D[i * 4 + 2] = (byte)white[2]; res.D[i * 4 + 3] = (byte)(op[i] ? 255 : 0); }
                double k = v.Scale * pupilScale; dy = v.Dy;
                if (pupilScale != 1)         // 작아진 눈동자는 눈 안에 보이는 자리로 옮긴다
                {
                    int yt = int.MaxValue, yb = -1;
                    for (int y = 0; y < S; y++) for (int x = Half; x < S; x++) if (op[y * S + x]) { if (y < yt) yt = y; if (y > yb) yb = y; }
                    double hh = yb - yt;
                    dy = (int)(Math.Round((Math.Min(Math.Max(CY + dy, yt + hh * 0.35), yb - hh * 0.35) - CY) / 3, MidpointRounding.ToEven) * 3);
                }
                Img ir = Resize(Iris(false), k); var lay = Rent(S, S);
                foreach (int cx in new[] { CX, S - CX }) OverAt(lay, ir, cx - ir.W / 2 + dx, CY - ir.H / 2 + dy);
                seen = RentMask(S * S);
                for (int i = 0; i < S * S; i++) { if (!op[i] || whiteEye) lay.D[i * 4 + 3] = 0; seen[i] = lay.D[i * 4 + 3] > 0; }
                OverTemp(res, lay);
                {                           // 상단 그림자 — 눈 안의 틀 윗선을 따라 고정, 눈동자 위에만 드리운다
                    int[] c = eyeCol["상단그림자"]; var sh = Rent(S, S);
                    for (int x = 0; x < S; x++)
                    {
                        int top = S; for (int y = 0; y < S; y++) if (op[y * S + x]) { top = y; break; }
                        for (int y = top; y < Math.Min(S, top + 16); y++)
                        {
                            int i = y * S + x; if (!op[i] || !seen[i]) continue;
                            sh.D[i * 4] = (byte)c[0]; sh.D[i * 4 + 1] = (byte)c[1]; sh.D[i * 4 + 2] = (byte)c[2]; sh.D[i * 4 + 3] = (byte)c[3];
                        }
                    }
                    OverTemp(res, sh);
                }
                {                           // 하이라이트는 그림자보다 위
                    Img hi = Resize(Iris(true), k); var l2 = Rent(S, S);
                    foreach (int cx in new[] { CX, S - CX }) OverAt(l2, hi, cx - hi.W / 2 + dx, CY - hi.H / 2 + dy);
                    for (int i = 0; i < S * S; i++) if (!op[i] || whiteEye) l2.D[i * 4 + 3] = 0;
                    OverTemp(res, l2);
                }
                eyeImg = res; eyeSeen = seen; eyeDy = dy; eyeKey = ek;
            }
            res = Copy(eyeImg); seen = eyeSeen; dy = eyeDy;
            if (inEyeKey != null) InEye(res, op, seen, dx, dy);
            if (pressed.HasValue) return Pressed(res, op, v);
            Lid(res, true, true, op, v.LidX, v.LidY);
            OverTemp(res, Line(Part(F("파츠-눈매-라디아"))));
            if (closed != null)
                for (int y = 0; y < S; y++) Buffer.BlockCopy(closed.D, (y * S + Half) * 4, res.D, (y * S + Half) * 4, (S - Half) * 4);
            return Brow(res, v);
        }

        private void InEye(Img res, bool[] op, bool[] seen, int dx, int dy)     // 눈동자 속의 덧그림(반짝 · 하트) — 눈에 «보이는» 눈동자의 가운데에
        {
            Img d = Part(inEyeKey);
            int x0 = int.MaxValue, x1 = -1, y0 = int.MaxValue, y1 = -1, vy0 = int.MaxValue, vy1 = -1;
            for (int y = 0; y < S; y++)
                for (int x = Half; x < S; x++)
                {
                    int i = y * S + x;
                    if (d.D[i * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
                    if (seen[i]) { if (y < vy0) vy0 = y; if (y > vy1) vy1 = y; }
                }
            if (x1 < 0 || vy1 < 0) return;
            var st = new Img(x1 - x0 + 1, y1 - y0 + 1);
            for (int y = 0; y < st.H; y++) Buffer.BlockCopy(d.D, ((y0 + y) * S + x0) * 4, st.D, y * st.W * 4, st.W * 4);
            double k = Math.Min(1, Math.Max(0.5, (vy1 - vy0 + 1) / (double)(st.H + 12)));
            if (k < 1) st = ResizeTo(st, Math.Max(PyRound(st.W * k / 6) * 6, 6), Math.Max(PyRound(st.H * k / 6) * 6, 6));
            int cx = (x0 + x1) / 2 + dx;
            int cy = (k < 1 || Math.Abs((vy0 + vy1) / 2.0 - (y0 + y1) / 2.0 - dy) > 9) ? (vy0 + vy1) / 2 : (y0 + y1) / 2 + dy;
            var q = Rent(S, S); int px = cx - st.W / 2, py = cy - st.H / 2;
            for (int y = 0; y < st.H; y++)
                for (int x = 0; x < st.W; x++)
                {
                    int tx = px + x, ty = py + y; if (tx < 0 || ty < 0 || tx >= S || ty >= S) continue;
                    Buffer.BlockCopy(st.D, (y * st.W + x) * 4, q.D, (ty * S + tx) * 4, 4);
                }
            Mirror(q);
            for (int i = 0; i < S * S; i++) if (!op[i]) q.D[i * 4 + 3] = 0;
            OverTemp(res, q);
        }

        /// <summary>눈썹 밑의 볼륨(눈두덩 그림자 · 쌍꺼풀) — 눈 안(op)에는 그리지 않는다.</summary>
        private void Lid(Img o, bool shadow, bool crease, bool[] op, int sx, int sy)
        {
            if (shadow)
            {
                double k; bool[] m = ShadowShape(out k); int[] c = eyeCol["눈두덩그림자"]; int a = Math.Min((int)(c[3] * k), 255);
                var l = Rent(S, S);
                for (int i = 0; i < S * S; i++) { l.D[i * 4] = (byte)c[0]; l.D[i * 4 + 1] = (byte)c[1]; l.D[i * 4 + 2] = (byte)c[2]; l.D[i * 4 + 3] = (byte)(m[i] && !op[i] ? a : 0); }
                OverTemp(o, l); Return(m);
            }
            if (crease)
            {
                bool[] m = Alpha(Part(F("파츠-쌍꺼풀-라디아"))); int[] c = eyeCol["쌍꺼풀"];
                if (sx != 0 || sy != 0)     // 쌍꺼풀은 눈매 선에 맞춰 자리를 옮긴다(왼쪽 반 · 오른쪽 반을 따로, 거울로)
                {
                    var r = RentMask(S * S);
                    for (int y = 0; y < S; y++)
                    {
                        int yy = Wrap(y - sy);
                        for (int x = 0; x < Half; x++) r[y * S + x] = m[yy * S + ((x + sx) % Half + Half) % Half];
                        for (int x = 0; x < S - Half; x++) r[y * S + Half + x] = m[yy * S + Half + ((x - sx) % (S - Half) + (S - Half)) % (S - Half)];
                    }
                    Return(m); m = r;
                }
                var l = Rent(S, S);
                for (int i = 0; i < S * S; i++) { l.D[i * 4] = (byte)c[0]; l.D[i * 4 + 1] = (byte)c[1]; l.D[i * 4 + 2] = (byte)c[2]; l.D[i * 4 + 3] = (byte)(m[i] && !op[i] ? c[3] : 0); }
                OverTemp(o, l); Return(m);
            }
        }

        private Img Brow(Img o, EyeValues v)
        {
            foreach (string f in eyeExtraKeys) OverTemp(o, Shift(Part(f), EyePlace(v)));     // 눈에 딸린 덧파츠(눈물) — 인물 눈매의 자리 · 각도를 따른다
            foreach (string f in extraKeys) Over(o, Part(f));                            // 표정의 덧선 — 눈썹 밑에 깔린다
            Over(o, BrowImage(v));
            return o;
        }

        private static double Slope(Img a)      // 오른쪽 눈썹의 기울기(도) — 가로로 줄 세워 안쪽 8분의 1과 바깥쪽 8분의 1의 가운데를 잇는다
        {
            var xs = new List<int>(); var ys = new List<int>();
            for (int y = 0; y < S; y++) for (int x = Half; x < S; x++) if (a.D[(y * S + x) * 4 + 3] > 0) { xs.Add(x); ys.Add(y); }
            int len = xs.Count; var idx = new int[len]; for (int i = 0; i < len; i++) idx[i] = i;
            int[] xa = xs.ToArray(); Array.Sort(xa, idx);            // 같은 가로 안의 차례는 정해지지 않는다(파이썬도 같다)
            int n = Math.Max(len / 8, 1); double y0 = 0, y1 = 0, x0 = 0, x1 = 0;
            for (int i = 0; i < n; i++) { y0 += ys[idx[i]]; x0 += xs[idx[i]]; y1 += ys[idx[len - n + i]]; x1 += xs[idx[len - n + i]]; }
            return Math.Atan2(y0 / n - y1 / n, x1 / n - x0 / n) * 180 / Math.PI;
        }

        /// <summary>갈래 · 맞춤 · 표정을 모두 먹인 마지막 눈썹 한 장.</summary>
        private Img BrowImage(EyeValues v)
        {
            if (browImage != null) return browImage;
            Img baseBrow = Part(F("파츠-눈썹-대칭")); Img br = Copy(browKey != null ? Part(browKey) : baseBrow);
            for (int i = 0; i < S * S; i++) { br.D[i * 4] = (byte)browColor[0]; br.D[i * 4 + 1] = (byte)browColor[1]; br.D[i * 4 + 2] = (byte)browColor[2]; }
            double ang = Math.Min(Math.Max(spec.BrowAngle, -12), 12); double gx = Math.Min(Math.Max(spec.BrowX, -9), 12), gy = Math.Min(Math.Max(spec.BrowY, -18), 6);
            if (expr != null)
            {
                double ea = expr.BrowAngle;
                if (ea != 0 && browKey != null)     // 눈썹 갈래마다 제 기울기가 다르다 — 표정이 돌린 뒤의 기울기가 기준 눈썹이 닿는 범위를 넘지 않게 줄인다(다만 절반은 남긴다)
                {
                    double t0 = Slope(br), b0 = Slope(baseBrow), d = ea;
                    double d2 = Math.Min(Math.Max(t0 + d, b0 + Math.Min(d, 0)), b0 + Math.Max(d, 0)) - t0;
                    ea = Math.Abs(d2) >= Math.Abs(d) / 2 && d2 * d > 0 ? d2 : d / 2;
                }
                ang += ea; gx += expr.BrowX; gy += expr.BrowY;
            }
            gy += v.BrowY;
            if (ang != 0 || gx != 0 || gy != 0)     // 오른쪽 눈썹을 제 가운데에서 돌리고 옮긴 뒤 거울로
            {
                int x0 = int.MaxValue, x1 = -1, y0 = int.MaxValue, y1 = -1;
                for (int y = 0; y < S; y++)
                    for (int x = 0; x < S; x++)
                    {
                        int i = (y * S + x) * 4;
                        if (x < Half) { br.D[i + 3] = 0; continue; }
                        if (br.D[i + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
                    }
                Img turned = Rotate(br, ang, (x0 + x1) / 2.0, (y0 + y1) / 2.0, gx, gy); Return(br); br = turned; Mirror(br);
            }
            browImage = br; return br;
        }

        /// <summary>이 눈매가 기준 눈매에서 얼마나 옮겨지고 기울었나(오른쪽 눈) → 가로 · 세로 · 각도 · 돌림 가운데.</summary>
        private double[] EyePlace(EyeValues v)
        {
            if (eyePlace != null) return eyePlace;
            double[] a = Measure(Alpha(Part(F("파츠-눈안-틀")))), b = Measure(Alpha(Part("얼굴/파츠-눈안-틀")));
            eyePlace = new[] { (int)(Math.Round((a[0] - b[0]) / 3, MidpointRounding.ToEven) * 3) + v.FitX, (int)(Math.Round((a[1] - b[1]) / 3, MidpointRounding.ToEven) * 3) + v.FitY, Math.Min(Math.Max(a[2] - b[2], -8), 8) + v.FitAngle, b[0], b[1] };
            return eyePlace;
        }
        private static double[] Measure(bool[] op)
        {
            int xi = int.MaxValue, xo = -1, yt = int.MaxValue, yb = -1;
            for (int y = 0; y < S; y++) for (int x = Half; x < S; x++) if (op[y * S + x]) { if (x < xi) xi = x; if (x > xo) xo = x; if (y < yt) yt = y; if (y > yb) yb = y; }
            double si = 0, so = 0; int ni = 0, no = 0;
            for (int y = 0; y < S; y++) for (int x = Half; x < S; x++) if (op[y * S + x]) { if (x <= xi + 6) { si += y; ni++; } if (x >= xo - 6) { so += y; no++; } }
            return new[] { (xi + xo) / 2.0, 0.3 * yt + 0.7 * yb, Math.Atan2(si / ni - so / no, xo - xi) * 180 / Math.PI };
        }

        /// <summary>오른쪽 반을 돌리고 옮긴 뒤 거울로.</summary>
        private Img Shift(Img im, double[] g)
        {
            if (g[0] == 0 && g[1] == 0 && g[2] == 0) return im;
            Img r = Copy(im);
            for (int y = 0; y < S; y++) for (int x = 0; x < Half; x++) r.D[(y * S + x) * 4 + 3] = 0;
            Img turned = Rotate(r, g[2], g[3], g[4], g[0], g[1]); Return(r); Mirror(turned); return turned;
        }

        /// <summary>눌린 눈 — 눈 안의 위쪽을 눈꺼풀이 덮는다: 자른 줄 위의 눈 · 눈매 선을 지우고 그 줄에 양 끝이 뾰족한 곧은 윗선(바깥 끝은 붉게)을 긋는다.</summary>
        private Img Pressed(Img res, bool[] op, EyeValues v)
        {
            OverTemp(res, Line(Part(F("파츠-눈매-라디아"))));
            int xi = int.MaxValue, xo = -1, yt = int.MaxValue, yb = -1;
            for (int y = 0; y < S; y++) for (int x = Half; x < S; x++) if (op[y * S + x]) { if (x < xi) xi = x; if (x > xo) xo = x; if (y < yt) yt = y; if (y > yb) yb = y; }
            double si = 0, so = 0; int ni = 0, no = 0;
            for (int y = 0; y < S; y++) for (int x = Half; x < S; x++) if (op[y * S + x]) { if (x <= xi + 6) { si += y; ni++; } if (x >= xo - 6) { so += y; no++; } }
            double ang = Math.Atan2(si / ni - so / no, xo - xi) * 0.25, tan = Math.Tan(ang);
            double cx = (xi + xo) / 2.0, yc = yt + (yb - yt) * pressed.Value; int x0 = xi - 21, x1 = xo + 33;
            int[] lineCol = eyeLine ?? new[] { 10, 4, 10 }, tail = { 124, 36, 30 };
            for (int y = 0; y < S; y++)
                for (int x = Half; x < S; x++)
                {
                    int i = (y * S + x) * 4; double line = yc - tan * (x - cx);
                    if (y < line && x > x0 - 30 && x < x1 + 30 && y > yt - 60) res.D[i + 3] = 0;
                    double t = (x - x0) / (double)(x1 - x0);
                    double h = 24 * Math.Min(1, Math.Min(Math.Pow(Math.Min(Math.Max(t, 0), 1) / 0.15, 0.7), Math.Pow(Math.Min(Math.Max(1 - t, 0), 1) / 0.15, 0.7)));
                    bool bar = t > 0 && t < 1 && Math.Abs(Math.Round((y - line) / 3, MidpointRounding.ToEven) * 3) <= Math.Max(h, 3) / 2;
                    if (bar)
                    {
                        int[] c = ((x / 3) * 3 - x0) / (double)(x1 - x0) > 0.72 ? tail : lineCol;
                        res.D[i] = (byte)c[0]; res.D[i + 1] = (byte)c[1]; res.D[i + 2] = (byte)c[2]; res.D[i + 3] = 255;
                    }
                    if (whiteEye && op[y * S + x] && y >= line && y < line + 21) { res.D[i] = 214; res.D[i + 1] = 200; res.D[i + 2] = 204; }
                }
            Mirror(res);
            var b = Rent(S, S);
            Lid(b, true, true, RentMask(S * S), v.LidX, v.LidY + (int)(Math.Round((yc - yt) * 0.7 / 3, MidpointRounding.ToEven) * 3));      // 눈두덩 그림자 · 쌍꺼풀은 덮인 만큼 따라 내려온다
            InnerOnly(b); OverTemp(b, res); return Brow(b, v);
        }

        /// <summary>눈꺼풀이 내려온 눈의 눈두덩 그림자 · 쌍꺼풀은 눈의 안쪽 끝 근처만 남기고 지운다 · 더 옅게 · 잘린 끝은 비스듬히.</summary>
        private static void InnerOnly(Img q)
        {
            double sum = 0; int cnt = 0;
            for (int y = 0; y < S; y++) { bool any = false; for (int x = 0; x < S && !any; x++) any = q.D[(y * S + x) * 4 + 3] > 0; if (any) { sum += y; cnt++; } }
            double mean = cnt > 0 ? sum / cnt : 0;
            for (int y = 0; y < S; y++)
            {
                double cut = cnt > 0 ? 132 + (y - mean) * 1.2 : 132; double lim = Math.Round(cut / 3, MidpointRounding.ToEven) * 3;
                for (int x = 0; x < S; x++) { int i = (y * S + x) * 4 + 3; q.D[i] = Math.Abs(x - S / 2.0) <= lim ? (byte)(q.D[i] * 0.5) : (byte)0; }
            }
        }

        /// <summary>눈썹 앞부분 밑의 세모 — 꼭짓점 셋: 눈썹 머리의 밑 · 눈썹 가운데의 밑 · 눈의 안쪽 끝.</summary>
        private static double[] Triangle(bool[] op, Img br)
        {
            int xi = int.MaxValue; for (int y = 0; y < S; y++) for (int x = Half; x < S; x++) if (op[y * S + x] && x < xi) xi = x;
            double sy = 0; int n = 0; for (int y = 0; y < S; y++) for (int x = Half; x <= Math.Min(S - 1, xi + 6); x++) if (op[y * S + x]) { sy += y; n++; }
            var cols = new List<int>(); var bot = new List<int>();
            for (int x = Half; x < S; x++) { int b = -1; for (int y = S - 1; y >= 0; y--) if (br.D[(y * S + x) * 4 + 3] > 0) { b = y; break; } if (b >= 0) { cols.Add(x); bot.Add(b); } }
            Func<double, int> at = xx => { int best = 0; double bd = double.MaxValue; for (int i = 0; i < cols.Count; i++) { double d = Math.Abs(cols[i] - xx); if (d < bd) { bd = d; best = i; } } return bot[best]; };
            int x0 = cols[0], x1 = cols[cols.Count - 1]; double xm = x0 + (x1 - x0) * 0.38;
            return new[] { x0 - 3, at(x0 + 6), xm, at(xm), xi - 6, sy / n };
        }

        /// <summary>눈두덩 그림자 = 눈썹뼈와 콧대가 만드는 음영 — 눈썹 앞부분 밑에서 콧대 쪽으로. 눈썹과 눈 사이가 가까우면 짙게 · 멀면 옅게.</summary>
        private bool[] ShadowShape(out double k)
        {
            EyeValues v = store.Eye(spec.Eye); Img br = BrowImage(v);
            double[] t = Triangle(Alpha(Part(F("파츠-눈안-틀"))), br), t0 = baseTriangle ?? (baseTriangle = Triangle(Alpha(Part("얼굴/파츠-눈안-틀")), Part("얼굴/파츠-눈썹-대칭")));
            int w3 = S / 3; var small = new bool[w3 * w3];
            FillPolygon(small, w3, new[] { (int)(t[0] / 3), (int)(t[2] / 3), (int)(t[4] / 3) }, new[] { (int)(t[1] / 3), (int)(t[3] / 3), (int)(t[5] / 3) });
            var m = RentMask(S * S);
            // 그림자는 눈썹보다 위로 가지 않는다 — 칸마다 눈썹의 아랫선보다 아래만 남긴다(눈썹 밖의 가로는 아랫선을 곧게 이어서)
            var lim = new double[S]; bool cut = false; var cols = new List<int>(); var bot = new List<int>();
            for (int x = Half; x < S; x++) { int b = -1; for (int y = S - 1; y >= 0; y--) if (br.D[(y * S + x) * 4 + 3] > 0) { b = y; break; } if (b >= 0) { cols.Add(x); bot.Add(b); } }
            if (cols.Count > 3)
            {
                cut = true; double mx = 0, my = 0; int n = cols.Count;
                for (int i = 0; i < n; i++) { mx += cols[i]; my += bot[i]; }
                mx /= n; my /= n; double sxx = 0, sxy = 0;
                for (int i = 0; i < n; i++) { sxx += (cols[i] - mx) * (cols[i] - mx); sxy += (cols[i] - mx) * (bot[i] - my); }
                double a1 = sxy / sxx, a0 = my - a1 * mx;
                for (int x = 0; x < S; x++) lim[x] = a1 * x + a0;
                for (int i = 0; i < n; i++) lim[cols[i]] = bot[i];
            }
            for (int y = 0; y < S; y++)
                for (int x = Half; x < S; x++)
                    m[y * S + x] = small[(y / 3) * w3 + x / 3] && (!cut || y > lim[x] + 3);
            for (int y = 0; y < S; y++) for (int x = 0; x < Half; x++) m[y * S + x] = m[y * S + S - 1 - x];
            double g = Math.Max(t[5] - t[1], 6), g0 = Math.Max(t0[5] - t0[1], 6);
            k = Math.Min(Math.Max(g0 / g, 0.55), 1.5);
            return m;
        }

        /// <summary>다각형 채우기(가로줄 훑기 — 그림 도구의 것과 같은 방식).</summary>
        private static void FillPolygon(bool[] im, int w, int[] px, int[] py)
        {
            int n = px.Length, ymin = int.MaxValue, ymax = int.MinValue;
            for (int i = 0; i < n; i++) { if (py[i] < ymin) ymin = py[i]; if (py[i] > ymax) ymax = py[i]; }
            for (int i = 0; i < n; i++)
            {
                int j = (i + 1) % n;
                if (py[i] == py[j]) for (int x = Math.Max(0, Math.Min(px[i], px[j])); x <= Math.Min(w - 1, Math.Max(px[i], px[j])); x++) if (py[i] >= 0 && py[i] < w) im[py[i] * w + x] = true;
            }
            int y0 = Math.Max(ymin, 0), y1 = Math.Min(ymax, w - 1); var xx = new List<float>();
            for (int y = y0; y <= y1; y++)
            {
                xx.Clear();
                for (int i = 0; i < n; i++)
                {
                    int j = (i + 1) % n; if (py[i] == py[j]) continue;
                    int lo = Math.Min(py[i], py[j]), hi = Math.Max(py[i], py[j]);
                    if (y < lo || y > hi) continue;
                    float x = (y - py[i]) * ((float)(px[j] - px[i]) / (py[j] - py[i])) + px[i];
                    xx.Add(x); if (y == hi && y < ymax) xx.Add(x);
                }
                xx.Sort();
                for (int i = 1; i < xx.Count; i += 2)
                {
                    int a = (int)Math.Floor(xx[i - 1] + 0.5f), b = (int)Math.Ceiling(xx[i] - 0.5f);
                    for (int x = Math.Max(a, 0); x <= Math.Min(b, w - 1); x++) im[y * w + x] = true;
                }
            }
        }

        // ───────── 옷 ─────────
        private void Clothes(Img o)
        {
            string ck = Key(spec.TeamColor) + Key(spec.ClothLine);
            if (ck != clothKey) BuildClothes(ck);
            Over(o, clothImg); Over(o, teamImg);
        }
        private void BuildClothes(string ck)
        {
            clothKey = null; Drop(ref clothImg); Drop(ref teamImg);
            Img cl = Copy(Part("옷/파이터/옷")); Img tm = Part("옷/파이터/팀색-틀"); int[] team = spec.TeamColor;
            if (spec.ClothLine != null)     // 옷의 검은 선 → 바로 옆 옷 색의 어두운 톤 — 팀 색 자리는 팀 색에서
            {
                int bx0 = S, bx1 = -1, by0 = S, by1 = -1;
                for (int y = 0; y < S; y++) for (int x = 0; x < S; x++) if (cl.D[(y * S + x) * 4 + 3] > 0) { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
                if (bx1 >= 0)
                {
                    int bw = bx1 - bx0 + 1, bh = by1 - by0 + 1, n = bw * bh;
                    var fill = new double[n * 3]; var has = new bool[n]; var dark = new bool[n]; var filled = new bool[n];
                    for (int y = 0; y < bh; y++)
                        for (int x = 0; x < bw; x++)
                        {
                            int si = ((by0 + y) * S + bx0 + x) * 4, i = y * bw + x; double r = cl.D[si], g = cl.D[si + 1], b = cl.D[si + 2];
                            if (tm.D[si + 3] > 0) { double mean = (tm.D[si] + tm.D[si + 1] + tm.D[si + 2]) / 3.0 / 255; r = mean * team[0]; g = mean * team[1]; b = mean * team[2]; }
                            has[i] = cl.D[si + 3] > 0; double sum = r + g + b; dark[i] = has[i] && sum <= 170;
                            if (has[i] && sum > 230) { filled[i] = true; fill[i * 3] = r; fill[i * 3 + 1] = g; fill[i * 3 + 2] = b; }
                        }
                    int[] oy = { -2, 2, 0, 0 }, ox = { 0, 0, -2, 2 };
                    for (int it = 0; it < 40; it++)
                    {
                        bool all = true; for (int i = 0; i < n && all; i++) if (dark[i] && !filled[i]) all = false;
                        if (all) break;
                        var add = new List<int>(); var val = new List<double>();
                        for (int y = 0; y < bh; y++)
                            for (int x = 0; x < bw; x++)
                            {
                                int i = y * bw + x; if (filled[i] || !has[i]) continue;
                                double r = 0, g = 0, b = 0; int c = 0;
                                for (int d = 0; d < 4; d++)
                                {
                                    int yy = Wrap(by0 + y + oy[d]) - by0, xx = Wrap(bx0 + x + ox[d]) - bx0;
                                    if (yy < 0 || yy >= bh || xx < 0 || xx >= bw) continue;
                                    int j = yy * bw + xx; if (!filled[j]) continue;
                                    r += fill[j * 3]; g += fill[j * 3 + 1]; b += fill[j * 3 + 2]; c++;
                                }
                                if (c > 0) { add.Add(i); val.Add(r / c); val.Add(g / c); val.Add(b / c); }
                            }
                        for (int a = 0; a < add.Count; a++) { int i = add[a]; filled[i] = true; fill[i * 3] = val[a * 3]; fill[i * 3 + 1] = val[a * 3 + 1]; fill[i * 3 + 2] = val[a * 3 + 2]; }
                    }
                    for (int y = 0; y < bh; y++)
                        for (int x = 0; x < bw; x++)
                        {
                            int i = y * bw + x; if (!dark[i]) continue;
                            double h, s, v, r, g, b; RgbToHsv(fill[i * 3] / 255, fill[i * 3 + 1] / 255, fill[i * 3 + 2] / 255, out h, out s, out v);
                            HsvToRgb(h, Math.Min(s * spec.ClothLine[1], 1), v * spec.ClothLine[0], out r, out g, out b);
                            int si = ((by0 + y) * S + bx0 + x) * 4; cl.D[si] = (byte)(r * 255); cl.D[si + 1] = (byte)(g * 255); cl.D[si + 2] = (byte)(b * 255);
                        }
                }
            }
            var t = Rent(S, S);
            for (int i = 0; i < S * S; i++)
            {
                if (tm.D[i * 4 + 3] == 0) continue;
                double mean = (tm.D[i * 4] + tm.D[i * 4 + 1] + tm.D[i * 4 + 2]) / 3.0 / 255;
                for (int c = 0; c < 3; c++) t.D[i * 4 + c] = (byte)Math.Min(Math.Max(mean * team[c], 0), 255);
                t.D[i * 4 + 3] = tm.D[i * 4 + 3];
            }
            clothImg = cl; teamImg = t; clothKey = ck; ReturnPart("옷/파이터/옷"); ReturnPart("옷/파이터/팀색-틀");
        }

        // ───────── 마지막 맞춤 ─────────
        /// <summary>2칸 격자(네 변 1칸 버림): 칸에서 가장 많은 색, 다 다르면 평균에 가장 가까운 점의 색 → 한 칸이 한 점인 그림.</summary>
        public static Img Snap(Img a)
        {
            var o = new Img(N, N); var c = new int[4, 3];
            for (int cy = 0; cy < N; cy++)
                for (int cx = 0; cx < N; cx++)
                {
                    int p0 = ((1 + cy * 2) * S + 1 + cx * 2) * 4, p1 = p0 + S * 4; byte[] sd = a.D;
                    if (sd[p0] == sd[p0 + 4] && sd[p0 + 1] == sd[p0 + 5] && sd[p0 + 2] == sd[p0 + 6] && sd[p0] == sd[p1] && sd[p0 + 1] == sd[p1 + 1] && sd[p0 + 2] == sd[p1 + 2] && sd[p0] == sd[p1 + 4] && sd[p0 + 1] == sd[p1 + 5] && sd[p0 + 2] == sd[p1 + 6])
                    { int q = (cy * N + cx) * 4; o.D[q] = sd[p0]; o.D[q + 1] = sd[p0 + 1]; o.D[q + 2] = sd[p0 + 2]; o.D[q + 3] = 255; continue; }
                    double mr = 0, mg = 0, mb = 0;
                    for (int k = 0; k < 4; k++)
                    {
                        int i = ((1 + cy * 2 + k / 2) * S + 1 + cx * 2 + k % 2) * 4;
                        c[k, 0] = a.D[i]; c[k, 1] = a.D[i + 1]; c[k, 2] = a.D[i + 2]; mr += c[k, 0]; mg += c[k, 1]; mb += c[k, 2];
                    }
                    mr /= 4; mg /= 4; mb /= 4; int best = 0; double bs = double.NegativeInfinity;
                    for (int k = 0; k < 4; k++)
                    {
                        int cnt = 0; for (int j = 0; j < 4; j++) if (c[j, 0] == c[k, 0] && c[j, 1] == c[k, 1] && c[j, 2] == c[k, 2]) cnt++;
                        double d = (c[k, 0] - mr) * (c[k, 0] - mr) + (c[k, 1] - mg) * (c[k, 1] - mg) + (c[k, 2] - mb) * (c[k, 2] - mb), sc = cnt * 1e7 - d;
                        if (sc > bs) { bs = sc; best = k; }
                    }
                    int di = (cy * N + cx) * 4; o.D[di] = (byte)c[best, 0]; o.D[di + 1] = (byte)c[best, 1]; o.D[di + 2] = (byte)c[best, 2]; o.D[di + 3] = 255;
                }
            return o;
        }

        // ───────── 그림 연산 ─────────
        private static int Wrap(int v) { return ((v % S) + S) % S; }
        private static byte Clip(int v) { return (byte)(v < 0 ? 0 : v > 255 ? 255 : v); }
        public static int PyRound(double v) { return (int)Math.Round(v, MidpointRounding.ToEven); }
        private bool[] Alpha(Img a) { bool[] m = RentMask(a.W * a.H); for (int i = 0; i < m.Length; i++) m[i] = a.D[i * 4 + 3] > 0; return m; }
        private bool[] LoadAlpha(string key) { Img a = store.Load(key, Rent); bool[] m = Alpha(a); Return(a); return m; }
        private static void Paint(Img o, bool[] m, bool[] also, int[] c)
        {
            for (int i = 0; i < m.Length; i++) if (m[i] && (also == null || also[i])) { o.D[i * 4] = (byte)c[0]; o.D[i * 4 + 1] = (byte)c[1]; o.D[i * 4 + 2] = (byte)c[2]; o.D[i * 4 + 3] = 255; }
        }
        private Img Flat(bool[] m, int[] c, int a)
        {
            var o = Rent(S, S);
            for (int i = 0; i < m.Length; i++) { o.D[i * 4] = Clip(c[0]); o.D[i * 4 + 1] = Clip(c[1]); o.D[i * 4 + 2] = Clip(c[2]); o.D[i * 4 + 3] = (byte)(m[i] ? a : 0); }
            return o;
        }
        private Img Tint(Img a, double[] mul)
        {
            var o = Rent(a.W, a.H);
            for (int i = 0; i < a.W * a.H; i++)
            {
                for (int c = 0; c < 3; c++) o.D[i * 4 + c] = (byte)Math.Min(Math.Max(a.D[i * 4 + c] * mul[c], 0), 255);
                o.D[i * 4 + 3] = a.D[i * 4 + 3];
            }
            return o;
        }
        private Img FlipX(Img a)
        {
            var o = Rent(a.W, a.H);
            byte[] d = a.D, e = o.D;
            for (int y = 0; y < a.H; y++) for (int x = 0; x < a.W; x++) { int si = (y * a.W + a.W - 1 - x) * 4, di = (y * a.W + x) * 4; e[di] = d[si]; e[di + 1] = d[si + 1]; e[di + 2] = d[si + 2]; e[di + 3] = d[si + 3]; }
            return o;
        }
        private static void Mirror(Img a)      // 왼쪽 반 ← 오른쪽 반의 거울
        {
            byte[] d = a.D;
            for (int y = 0; y < S; y++) for (int x = 0; x < Half; x++) { int si = (y * S + S - 1 - x) * 4, di = (y * S + x) * 4; d[di] = d[si]; d[di + 1] = d[si + 1]; d[di + 2] = d[si + 2]; d[di + 3] = d[si + 3]; }
        }
        private static Img Resize(Img a, double k) { return k == 1 ? a : ResizeTo(a, PyRound(a.W * k), PyRound(a.H * k)); }
        private static Img ResizeTo(Img a, int w, int h)       // 가장 가까운 점으로
        {
            var o = new Img(w, h);
            for (int y = 0; y < h; y++)
            {
                int sy = Math.Min(a.H - 1, (int)((y + 0.5) * a.H / h));
                for (int x = 0; x < w; x++) { int sx = Math.Min(a.W - 1, (int)((x + 0.5) * a.W / w)); Buffer.BlockCopy(a.D, (sy * a.W + sx) * 4, o.D, (y * w + x) * 4, 4); }
            }
            return o;
        }
        private Img Rotate(Img a, double deg, double cx, double cy, double tx, double ty)     // 가운데에서 돌리고 옮긴다(가장 가까운 점으로 · 시계 반대 방향이 +)
        {
            double ang = -(deg % 360.0) * Math.PI / 180, ca = Math.Round(Math.Cos(ang), 15), sa = Math.Round(Math.Sin(ang), 15);
            double m0 = ca, m1 = sa, m3 = -sa, m4 = ca;
            double m2 = m0 * (-cx - tx) + m1 * (-cy - ty) + cx, m5 = m3 * (-cx - tx) + m4 * (-cy - ty) + cy;
            Img o = Rent(a.W, a.H); byte[] ad = a.D, od = o.D;
            int bx0 = a.W, bx1 = -1, by0 = a.H, by1 = -1;
            for (int y = 0; y < a.H; y++) for (int x = 0; x < a.W; x++) if (ad[(y * a.W + x) * 4 + 3] != 0) { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
            if (bx1 < 0) return o;
            double lx = double.MaxValue, hx = double.MinValue, ly = double.MaxValue, hy = double.MinValue;
            for (int q = 0; q < 4; q++)
            {
                double u = (q % 2 == 0 ? bx0 : bx1 + 1) - m2, w = (q / 2 == 0 ? by0 : by1 + 1) - m5, fx = m0 * u - m1 * w, fy = m1 * u + m0 * w;
                if (fx < lx) lx = fx; if (fx > hx) hx = fx; if (fy < ly) ly = fy; if (fy > hy) hy = fy;
            }
            int dx0 = Math.Max(0, (int)Math.Floor(lx) - 3), dx1 = Math.Min(a.W - 1, (int)Math.Ceiling(hx) + 3), dy0 = Math.Max(0, (int)Math.Floor(ly) - 3), dy1 = Math.Min(a.H - 1, (int)Math.Ceiling(hy) + 3);
            for (int y = dy0; y <= dy1; y++)
                for (int x = dx0; x <= dx1; x++)
                {
                    double xin = m0 * (x + 0.5) + m1 * (y + 0.5) + m2, yin = m3 * (x + 0.5) + m4 * (y + 0.5) + m5;
                    if (xin < 0 || yin < 0) continue; int sx = (int)xin, sy = (int)yin; if (sx >= a.W || sy >= a.H) continue;
                    int si = (sy * a.W + sx) * 4, di = (y * a.W + x) * 4;
                    if (ad[si + 3] == 0) continue;
                    od[di] = ad[si]; od[di + 1] = ad[si + 1]; od[di + 2] = ad[si + 2]; od[di + 3] = ad[si + 3];
                }
            return o;
        }
        private void OverTemp(Img dst, Img src) { Over(dst, src); Return(src); }     // 얹고 나면 다시 쓰지 않는 그림
        private static void Over(Img dst, Img src) { OverAt(dst, src, 0, 0); }
        private static void OverAt(Img dst, Img src, int ox, int oy)      // 위에 겹치기(투명도 계산은 그림 도구와 같게)
        {
            for (int sy = 0; sy < src.H; sy++)
            {
                int dy = sy + oy; if (dy < 0 || dy >= dst.H) continue;
                for (int sx = 0; sx < src.W; sx++)
                {
                    int dx = sx + ox; if (dx < 0 || dx >= dst.W) continue;
                    int si = (sy * src.W + sx) * 4, di = (dy * dst.W + dx) * 4; uint sa = src.D[si + 3];
                    if (sa == 0) continue;
                    if (sa == 255) { dst.D[di] = src.D[si]; dst.D[di + 1] = src.D[si + 1]; dst.D[di + 2] = src.D[si + 2]; dst.D[di + 3] = 255; continue; }
                    uint da = dst.D[di + 3], blend = da * (255 - sa), outa = sa * 255 + blend, c1 = sa * 255 * 255 * 128 / outa, c2 = 255 * 128 - c1;
                    for (int c = 0; c < 3; c++) { uint t = src.D[si + c] * c1 + dst.D[di + c] * c2 + (0x80 << 7); dst.D[di + c] = (byte)((((t >> 8) + t) >> 8) >> 7); }
                    uint ta = outa + 0x80; dst.D[di + 3] = (byte)(((ta >> 8) + ta) >> 8);
                }
            }
        }

        // ───────── 색 ─────────
        private static double Mod1(double v) { v = v % 1.0; return v < 0 ? v + 1 : v; }
        private static int[] HsvInt(double h, double s, double v) { double r, g, b; HsvToRgb(h, s, v, out r, out g, out b); return new[] { PyRound(r * 255), PyRound(g * 255), PyRound(b * 255) }; }
        public static void RgbToHsv(double r, double g, double b, out double h, out double s, out double v)
        {
            double maxc = Math.Max(r, Math.Max(g, b)), minc = Math.Min(r, Math.Min(g, b)), range = maxc - minc; v = maxc;
            if (minc == maxc) { h = 0; s = 0; return; }
            s = range / maxc; double rc = (maxc - r) / range, gc = (maxc - g) / range, bc = (maxc - b) / range;
            h = r == maxc ? bc - gc : g == maxc ? 2.0 + rc - bc : 4.0 + gc - rc; h = Mod1(h / 6.0);
        }
        public static void HsvToRgb(double h, double s, double v, out double r, out double g, out double b)
        {
            if (s == 0) { r = g = b = v; return; }
            int i = (int)(h * 6.0); double f = h * 6.0 - i, p = v * (1.0 - s), q = v * (1.0 - s * f), t = v * (1.0 - s * (1.0 - f));
            switch (((i % 6) + 6) % 6)
            {
                case 0: r = v; g = t; b = p; break; case 1: r = q; g = v; b = p; break; case 2: r = p; g = v; b = t; break;
                case 3: r = p; g = q; b = v; break; case 4: r = t; g = p; b = v; break; default: r = v; g = p; b = q; break;
            }
        }
        private static void RgbToHls(double r, double g, double b, out double h, out double l, out double s)
        {
            double maxc = Math.Max(r, Math.Max(g, b)), minc = Math.Min(r, Math.Min(g, b)), sum = maxc + minc, range = maxc - minc; l = sum / 2.0;
            if (minc == maxc) { h = 0; s = 0; return; }
            s = l <= 0.5 ? range / sum : range / (2.0 - maxc - minc);
            double rc = (maxc - r) / range, gc = (maxc - g) / range, bc = (maxc - b) / range;
            h = r == maxc ? bc - gc : g == maxc ? 2.0 + rc - bc : 4.0 + gc - rc; h = Mod1(h / 6.0);
        }
        private static void HlsToRgb(double h, double l, double s, out double r, out double g, out double b)
        {
            if (s == 0) { r = g = b = l; return; }
            double m2 = l <= 0.5 ? l * (1.0 + s) : l + s - l * s, m1 = 2.0 * l - m2;
            r = HlsV(m1, m2, h + 1.0 / 3); g = HlsV(m1, m2, h); b = HlsV(m1, m2, h - 1.0 / 3);
        }
        private static double HlsV(double m1, double m2, double hue)
        {
            hue = Mod1(hue);
            if (hue < 1.0 / 6) return m1 + (m2 - m1) * hue * 6.0;
            if (hue < 0.5) return m2;
            if (hue < 2.0 / 3) return m1 + (m2 - m1) * (2.0 / 3 - hue) * 6.0;
            return m1;
        }
    }
}
