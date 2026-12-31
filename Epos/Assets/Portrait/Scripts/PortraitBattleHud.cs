// 3대3 전투 화면 위에 유닛마다 초상화를 띄우고, 싸움에 따라 표정을 바꾼다(덧층 — 표현 전용).
// 전투 장면 · 전투 코드는 고치지 않는다: 장면이 열리면 스스로 붙고, 유닛의 머리 위 HP 바(그림)만 읽는다. 시뮬은 모른다.
//  - 평소 → 맞으면 잠깐 찡그림 → 체력이 낮으면 힘든 얼굴 → 쓰러지면 감은 눈 · 상대편이 모두 쓰러지면 웃음. 다시 하기로 일어서면 처음으로.
//  - 막기 · 패링 같은 사건에는 반응하지 않는다(사건의 통로가 밖에 열려 있지 않다 — 제제 2026-12-09 «체력만 읽어서 바꾼다»).
//  - 초상화는 뒤에서(다른 실) 미리 얹어 두고 그림만 갈아 끼운다 — 싸움이 멈칫하지 않게. 인물의 생김새는 ⚑ 본보기(인물 데이터와 아직 잇지 않음).
using System;
using System.Collections;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

using Battles.Simulation;
using Characters;

namespace Epos.Portrait
{
    public sealed class PortraitBattleHud : MonoBehaviour
    {
        private const string SceneName = "Battle3v3Scene";

        // ── ⚑ 임시값 ──
        private const float SlotSize = 104f, SlotGap = 10f, Margin = 14f, Frame = 4f, BarHeight = 8f;
        private const float HurtSeconds = 0.3f;          // 맞은 뒤 찡그린 얼굴을 보이는 시간
        private const float WeakRatio = 0.35f;           // 이 아래면 힘든 얼굴
        private const float RatioEpsilon = 0.002f;
        private const int MaxWorkers = 3;                // 뒤에서 얹는 일꾼 수(일꾼마다 얹어 둔 층 약 50MB를 잠깐 쓴다)
        private const int Small = PortraitComposer.N / 2;   // 띄우는 그림은 반으로 줄여 둔다(메모리)

        private enum Face { Normal = 0, Hurt = 1, Weak = 2, Down = 3, Win = 4 }
        private static readonly string[] FaceExpression = { null, "화남3", "슬픔3", "슬픔4", "기쁨4" };
        private static readonly Color AllyColor = new Color(0.25f, 0.55f, 1f, 1f), EnemyColor = new Color(0.95f, 0.25f, 0.25f, 1f);
        private static readonly int[] AllyTeam = { 64, 140, 255 }, EnemyTeam = { 242, 64, 64 }, AllyBack = { 44, 56, 84 }, EnemyBack = { 84, 48, 48 };

        private sealed class Slot
        {
            public Character Character; public BattleTeam Team;
            public Transform Bar, Fill; public float FullScale; public bool Seen, Down;
            public float Ratio = 1f, HurtUntil;
            public readonly Texture2D[] Textures = new Texture2D[5];
            public RectTransform Root; public RawImage Image; public RectTransform BarFill; public Face Shown = (Face)(-1);
        }

        private struct Done { public int Slot; public Face Face; public byte[] Pixels; public string Error; }

        private static PortraitBattleHud current;
        // 얹어 둔 평소 얼굴(장면을 다시 읽어도 남는다): 편성 화면이 떠 있는 동안 얹은 것을 전투가 이어 쓴다. 한 장 약 0.4MB.
        private static readonly ConcurrentDictionary<(int Look, BattleTeam Team), byte[]> normalFaces = new ConcurrentDictionary<(int Look, BattleTeam Team), byte[]>();
        private readonly List<Slot> slots = new List<Slot>();
        private readonly ConcurrentQueue<Done> done = new ConcurrentQueue<Done>();
        private CancellationTokenSource cancel;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void Boot()
        {
            SceneManager.sceneLoaded -= OnSceneLoaded; SceneManager.sceneLoaded += OnSceneLoaded;
            Attach(SceneManager.GetActiveScene());
        }
        private static void OnSceneLoaded(UnityEngine.SceneManagement.Scene scene, LoadSceneMode mode) { Attach(scene); }
        private static void Attach(UnityEngine.SceneManagement.Scene scene)
        {
            if (scene.name != SceneName || FindAnyObjectByType<PortraitBattleHud>() != null) return;
            new GameObject("PortraitBattleHud").AddComponent<PortraitBattleHud>();
        }

        /// <summary>다른 표현(궁극기 컷인)이 그 캐릭터의 평소 얼굴을 빌려 쓴다. 덧층이 없거나 아직 얹지 못했으면 false.</summary>
        public static bool TryGetFace(Character character, out Texture texture)
        {
            texture = null;
            if (current == null || character == null) return false;
            foreach (Slot s in current.slots)
                if (s.Character == character) { texture = s.Textures[(int)Face.Normal]; return texture != null; }
            return false;
        }

        /// <summary>그 캐릭터의 초상화 칸(다른 표현이 곁에 표시를 붙인다 — 너비 = 그림 한 변 · 그 아래가 체력 띠). 덧층이 없거나 아직 만들지 않았으면 false.</summary>
        public static bool TryGetSlot(Character character, out RectTransform root)
        {
            root = null;
            if (current == null || character == null) return false;
            foreach (Slot s in current.slots)
                if (s.Character == character) { root = s.Root; return root != null; }
            return false;
        }

        /// <summary>본보기 번호(기사마다 하나 — PortraitLooks)의 생김새(⚑ 본보기 — 인물 데이터와 이으면 이 함수만 바꾼다).</summary>
        public static PortraitSpec SpecFor(int look, BattleTeam team)
        {
            PortraitSpec s;
            switch (look % PortraitLooks.Count)
            {
                case 4: s = PortraitPresets.Make("가"); s.Front = "둥근"; s.Back = "물결단발"; s.HairColor = new[] { 150, 64, 60 }; s.Iris = "붉은"; break;
                case 5: s = PortraitPresets.Make("나"); s.Front = "눈가림"; s.Back = "풀린긴머리"; s.HairColor = new[] { 92, 112, 150 }; s.Iris = "회색"; break;
                default: s = PortraitPresets.Make(PortraitPresets.Names[look % PortraitLooks.Count]); break;
            }
            s.Mouth = null; s.Clothes = true;
            s.TeamColor = team == BattleTeam.Ally ? AllyTeam : EnemyTeam; s.Background = team == BattleTeam.Ally ? AllyBack : EnemyBack;
            return s;
        }

        private IEnumerator Start()
        {
            current = this;
            yield return null; yield return null;         // 전투 쪽이 Start 에서 캐릭터를 모은 뒤에
            var found = new List<Character>(FindObjectsByType<Character>(FindObjectsSortMode.None));
            found.RemoveAll(c => c == null || !c.gameObject.activeInHierarchy);
            found.Sort((a, b) =>             // 편끼리 · 위에서 아래로(화면에 선 차례대로)
            {
                int t = a.BattleTeam.CompareTo(b.BattleTeam); if (t != 0) return t;
                int y = b.transform.position.y.CompareTo(a.transform.position.y); return y != 0 ? y : string.CompareOrdinal(a.name, b.name);
            });
            if (found.Count == 0) yield break;

            var canvasObject = new GameObject("Canvas", typeof(Canvas), typeof(CanvasScaler));
            canvasObject.transform.SetParent(transform, false);
            var canvas = canvasObject.GetComponent<Canvas>(); canvas.renderMode = RenderMode.ScreenSpaceOverlay; canvas.sortingOrder = 50;
            var scaler = canvasObject.GetComponent<CanvasScaler>(); scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1280, 720); scaler.matchWidthOrHeight = 1f;

            int[] looks = PortraitLooks.Assign(found.ConvertAll(c => string.IsNullOrEmpty(c.DataId) ? c.name : c.DataId));
            int allies = 0, enemies = 0; var specs = new List<PortraitSpec>();
            for (int i = 0; i < found.Count; i++)
            {
                var slot = new Slot { Character = found[i], Team = found[i].BattleTeam };
                bool ally = slot.Team == BattleTeam.Ally; int row = ally ? allies++ : enemies++;
                Build(slot, canvasObject.transform, ally, row);
                slots.Add(slot); specs.Add(SpecFor(looks[i], slot.Team));
            }
            var spareLooks = new List<int>();
            for (int look = 0; look < PortraitLooks.Count; look++)
                if (Array.IndexOf(looks, look, 0, allies) < 0) spareLooks.Add(look);          // 우리 편이 앞에 온다(위의 차례)

            // 파츠 묶음은 여기(주 실)에서 읽어 두고, 얹기는 뒤에서 한다.
            string manifest = Resources.Load<TextAsset>("Portrait/manifest").text;
            var blobs = new Dictionary<string, byte[]> { { "hair", Resources.Load<TextAsset>("Portrait/parts_hair").bytes }, { "face", Resources.Load<TextAsset>("Portrait/parts_face").bytes } };
            cancel = new CancellationTokenSource(); CancellationToken token = cancel.Token;
            List<BattleTeam> teams = slots.ConvertAll(s => s.Team);
            int workers = Mathf.Clamp(SystemInfo.processorCount - 1, 1, MaxWorkers);
            for (int w = 0; w < workers; w++) { int first = w; Task.Run(() => ComposeSome(manifest, blobs, specs, looks, teams, spareLooks, first, workers, token), token); }
        }

        // 뒤에서: 일꾼마다 제 몫의 유닛의 평소 얼굴을 먼저 다 얹고(빈 칸이 오래 남지 않게), 편성 화면에서 새로 고를 수 있는 우리 편의 다른 얼굴도 미리 얹어 둔다. 나머지 표정은 그 뒤에 유닛 하나씩 이어서
        // — 같은 인물은 바뀌지 않는 층을 다시 쓰므로 빠르다. 마지막에 얹은 유닛부터 거꾸로 가면 그 층도 버리지 않는다.
        private void ComposeSome(string manifest, Dictionary<string, byte[]> blobs, List<PortraitSpec> specs, int[] looks, List<BattleTeam> teams, List<int> spareLooks, int first, int step, CancellationToken token)
        {
            try
            {
                var composer = new PortraitComposer(new PartStore(manifest, b => blobs[b]));
                int last = first;
                for (int i = first; i < specs.Count; i += step)
                {
                    if (token.IsCancellationRequested) return;
                    byte[] pixels;
                    if (!normalFaces.TryGetValue((looks[i], teams[i]), out pixels)) normalFaces[(looks[i], teams[i])] = pixels = ComposeOne(composer, specs[i], Face.Normal);
                    done.Enqueue(new Done { Slot = i, Face = Face.Normal, Pixels = pixels }); last = i;
                }
                for (int i = first; i < spareLooks.Count; i += step)
                {
                    if (token.IsCancellationRequested) return;
                    var key = (spareLooks[i], BattleTeam.Ally);
                    if (!normalFaces.ContainsKey(key)) normalFaces[key] = ComposeOne(composer, SpecFor(spareLooks[i], BattleTeam.Ally), Face.Normal);
                }
                for (int i = last; i >= first; i -= step)
                    for (int f = (int)Face.Normal + 1; f < FaceExpression.Length; f++)
                    {
                        if (i >= specs.Count || token.IsCancellationRequested) return;
                        done.Enqueue(new Done { Slot = i, Face = (Face)f, Pixels = ComposeOne(composer, specs[i], (Face)f) });
                    }
            }
            catch (Exception e) { done.Enqueue(new Done { Error = e.ToString() }); }
        }

        private static byte[] ComposeOne(PortraitComposer composer, PortraitSpec spec, Face face)
        {
            spec.Expression = FaceExpression[(int)face];
            return Halve(composer.Compose(spec));
        }

        /// <summary>반으로 줄인다(네 점의 평균) · 줄의 차례를 유니티 텍스처에 맞게 뒤집는다(아래에서 위로).</summary>
        public static byte[] Halve(Img img)
        {
            int n = img.W / 2, m = img.H / 2; var o = new byte[n * m * 4]; byte[] d = img.D;
            for (int y = 0; y < m; y++)
                for (int x = 0; x < n; x++)
                {
                    int a = (y * 2 * img.W + x * 2) * 4, b = a + img.W * 4, q = ((m - 1 - y) * n + x) * 4;
                    for (int c = 0; c < 3; c++) o[q + c] = (byte)((d[a + c] + d[a + 4 + c] + d[b + c] + d[b + 4 + c] + 2) / 4);
                    o[q + 3] = 255;
                }
            return o;
        }

        private static void Build(Slot slot, Transform canvas, bool ally, int row)
        {
            var root = Rect("Portrait", canvas, ally ? new Vector2(0, 1) : new Vector2(1, 1));
            root.sizeDelta = new Vector2(SlotSize, SlotSize + BarHeight + 2); slot.Root = root;
            root.anchoredPosition = new Vector2(ally ? Margin : -Margin, -Margin - row * (SlotSize + BarHeight + 2 + SlotGap));
            var frame = Rect("Frame", root, new Vector2(0, 1)); frame.sizeDelta = new Vector2(SlotSize, SlotSize);
            frame.gameObject.AddComponent<Image>().color = ally ? AllyColor : EnemyColor;
            var face = Rect("Face", frame, new Vector2(0, 1)); face.sizeDelta = new Vector2(SlotSize - Frame * 2, SlotSize - Frame * 2); face.anchoredPosition = new Vector2(Frame, -Frame);
            slot.Image = face.gameObject.AddComponent<RawImage>(); slot.Image.color = new Color(0, 0, 0, 0.6f);
            var bar = Rect("Bar", root, new Vector2(0, 1)); bar.sizeDelta = new Vector2(SlotSize, BarHeight); bar.anchoredPosition = new Vector2(0, -SlotSize - 2);
            bar.gameObject.AddComponent<Image>().color = new Color(0, 0, 0, 0.7f);
            slot.BarFill = Rect("Fill", bar, new Vector2(0, 1)); slot.BarFill.sizeDelta = new Vector2(SlotSize, BarHeight);
            slot.BarFill.gameObject.AddComponent<Image>().color = ally ? AllyColor : EnemyColor;
            foreach (var g in root.GetComponentsInChildren<Graphic>()) g.raycastTarget = false;
        }

        private static RectTransform Rect(string name, Transform parent, Vector2 corner)
        {
            var r = new GameObject(name, typeof(RectTransform)).GetComponent<RectTransform>();
            r.SetParent(parent, false); r.anchorMin = r.anchorMax = r.pivot = corner; r.anchoredPosition = Vector2.zero;
            return r;
        }

        private void Update()
        {
            Done d;
            while (done.TryDequeue(out d))
            {
                if (d.Error != null) { Debug.LogError("[초상화] 얹기 실패: " + d.Error); continue; }
                var t = new Texture2D(Small, Small, TextureFormat.RGBA32, true) { filterMode = FilterMode.Trilinear, wrapMode = TextureWrapMode.Clamp };
                t.SetPixelData(d.Pixels, 0); t.Apply(true, true);
                slots[d.Slot].Textures[(int)d.Face] = t; slots[d.Slot].Shown = (Face)(-1);
            }
            if (slots.Count == 0) return;

            bool allyStanding = false, enemyStanding = false, allSeen = true;
            foreach (Slot s in slots)
            {
                Read(s);
                if (!s.Seen) allSeen = false;
                if (!s.Down) { if (s.Team == BattleTeam.Ally) allyStanding = true; else enemyStanding = true; }
            }
            foreach (Slot s in slots)
            {
                bool won = allSeen && (s.Team == BattleTeam.Ally ? !enemyStanding : !allyStanding);
                Face f = s.Down ? Face.Down : won ? Face.Win : Time.time < s.HurtUntil ? Face.Hurt : s.Ratio < WeakRatio ? Face.Weak : Face.Normal;
                s.BarFill.sizeDelta = new Vector2(SlotSize * (s.Down ? 0f : s.Ratio), BarHeight);
                if (f == s.Shown) continue;
                Texture2D t = s.Textures[(int)f] ?? s.Textures[(int)Face.Normal];
                if (t == null) continue;
                s.Image.texture = t; s.Image.color = s.Down ? new Color(0.55f, 0.55f, 0.6f, 1f) : Color.white;
                if (s.Textures[(int)f] != null) s.Shown = f;
            }
        }

        // 유닛의 머리 위 HP 바(전투 쪽이 캐릭터 밑에 붙인 그림)를 읽는다: 꺼져 있으면 전투 불능, 채움의 가로 길이 = 남은 체력.
        private static void Read(Slot s)
        {
            if (s.Character == null) { s.Down = s.Seen; return; }
            if (s.Bar == null)
            {
                s.Bar = s.Character.transform.Find("HpBar"); s.Fill = s.Bar != null ? s.Bar.Find("Fill") : null;
                if (s.Bar == null || s.Fill == null) { s.Bar = null; return; }
            }
            if (!s.Bar.gameObject.activeSelf) { s.Down = s.Seen; return; }
            float scale = s.Fill.localScale.x;
            if (!s.Seen || s.Down) { s.Seen = true; s.Down = false; s.FullScale = Mathf.Max(s.FullScale, scale); s.Ratio = s.FullScale > 0 ? scale / s.FullScale : 1f; s.HurtUntil = 0f; return; }
            if (scale > s.FullScale) s.FullScale = scale;
            float ratio = s.FullScale > 0 ? Mathf.Clamp01(scale / s.FullScale) : 1f;
            if (ratio < s.Ratio - RatioEpsilon) s.HurtUntil = Time.time + HurtSeconds;
            s.Ratio = ratio;
        }

        private void OnDestroy()
        {
            if (current == this) current = null;
            if (cancel != null) { cancel.Cancel(); cancel.Dispose(); cancel = null; }
            foreach (Slot s in slots) foreach (Texture2D t in s.Textures) if (t != null) Destroy(t);
            slots.Clear();
        }
    }
}
