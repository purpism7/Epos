// 초상화 파츠 묶음을 읽는다 — manifest.txt(이름 · 자리 · 크기 · 눈매 값) + parts_<갈래>.bytes(잘라 낸 네모의 RGBA를 눌러 이어 붙인 것).
// 유니티에 기대지 않는 순수 C#이다(유니티 밖에서도 같은 코드로 시험한다). 그림의 줄은 위에서 아래로.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.Compression;

namespace Epos.Portrait
{
    /// <summary>RGBA 그림 한 장(줄은 위에서 아래로).</summary>
    public sealed class Img
    {
        public readonly int W, H;
        public readonly byte[] D;
        public Img(int w, int h) { W = w; H = h; D = new byte[w * h * 4]; }
        public Img Clone() { var o = new Img(W, H); Buffer.BlockCopy(D, 0, o.D, 0, D.Length); return o; }
    }

    /// <summary>눈매 갈래마다의 맞춤 값.</summary>
    public sealed class EyeValues
    {
        public double Scale = 1; public int Dy, LidX, LidY, BrowY, FitX, FitY; public double FitAngle;
    }

    public sealed class PartStore
    {
        private struct Entry { public string Blob; public int Off, Len, W, H, X, Y, w, h; }
        private readonly Dictionary<string, Entry> entries = new Dictionary<string, Entry>();
        private readonly Dictionary<string, EyeValues> eyes = new Dictionary<string, EyeValues>();
        private readonly Dictionary<string, byte[]> blobs = new Dictionary<string, byte[]>();
        private readonly Func<string, byte[]> loadBlob;

        /// <param name="manifestText">manifest.txt의 글</param>
        /// <param name="loadBlob">갈래 이름(hair · face)을 받아 parts_<갈래>.bytes의 내용을 돌려준다</param>
        public PartStore(string manifestText, Func<string, byte[]> loadBlob)
        {
            this.loadBlob = loadBlob;
            var inv = CultureInfo.InvariantCulture;
            foreach (string raw in manifestText.Split('\n'))
            {
                string line = raw.TrimEnd('\r');
                if (line.Length == 0) continue;
                string[] c = line.Split('\t');
                if (c[0] == "P")
                    entries[c[1]] = new Entry { Blob = c[2], Off = int.Parse(c[3], inv), Len = int.Parse(c[4], inv), W = int.Parse(c[5], inv), H = int.Parse(c[6], inv), X = int.Parse(c[7], inv), Y = int.Parse(c[8], inv), w = int.Parse(c[9], inv), h = int.Parse(c[10], inv) };
                else if (c[0] == "E")
                    eyes[c[1]] = new EyeValues { Scale = double.Parse(c[2], inv), Dy = int.Parse(c[3], inv), LidX = int.Parse(c[4], inv), LidY = int.Parse(c[5], inv), BrowY = int.Parse(c[6], inv), FitX = int.Parse(c[7], inv), FitY = int.Parse(c[8], inv), FitAngle = double.Parse(c[9], inv) };
            }
        }

        public bool Has(string key) { return entries.ContainsKey(key); }
        public bool HasEye(string name) { return eyes.ContainsKey(name); }
        public EyeValues Eye(string name) { EyeValues v; return name != null && eyes.TryGetValue(name, out v) ? v : new EyeValues(); }

        /// <summary>이름이 <paramref name="prefix"/>로 시작하는 파츠의 나머지 이름들(고르기 목록용).</summary>
        public List<string> Names(string prefix)
        {
            var set = new SortedSet<string>(StringComparer.Ordinal);
            foreach (string k in entries.Keys)
                if (k.StartsWith(prefix, StringComparison.Ordinal)) { string r = k.Substring(prefix.Length); int i = r.IndexOf('/'); set.Add(i < 0 ? r : r.Substring(0, i)); }
            return new List<string>(set);
        }
        public List<string> EyeNames() { var l = new List<string>(eyes.Keys); l.Sort(StringComparer.Ordinal); return l; }

        /// <summary>파츠 한 장을 제 크기의 새 그림으로 푼다(부를 때마다 새 그림 — 고쳐 써도 된다).</summary>
        /// <param name="rent">그림(가로 · 세로 · 모두 0)을 내주는 곳. 없으면 새로 만든다.</param>
        public Img Load(string key, Func<int, int, Img> rent = null)
        {
            Entry e;
            if (!entries.TryGetValue(key, out e)) throw new KeyNotFoundException("없는 파츠: " + key);
            Img img = rent != null ? rent(e.W, e.H) : new Img(e.W, e.H);
            if (e.w == 0 || e.h == 0) return img;
            byte[] blob;
            if (!blobs.TryGetValue(e.Blob, out blob)) { blob = loadBlob(e.Blob); blobs[e.Blob] = blob; }
            int row = e.w * 4;
            using (var ms = new MemoryStream(blob, e.Off, e.Len, false))
            using (var z = new DeflateStream(ms, CompressionMode.Decompress))
            {
                for (int y = 0; y < e.h; y++)
                {
                    int at = ((e.Y + y) * e.W + e.X) * 4, end = at + row;
                    while (at < end) { int n = z.Read(img.D, at, end - at); if (n <= 0) throw new InvalidDataException("파츠가 덜 풀렸다: " + key); at += n; }
                }
            }
            return img;
        }
    }
}
