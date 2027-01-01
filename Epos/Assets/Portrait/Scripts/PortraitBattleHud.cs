// 3대3 전투 화면 위에 유닛마다 초상화를 띄우고, 싸움에 따라 표정을 바꾼다(덧층 — 표현 전용).
// 전투 장면 · 전투 코드는 고치지 않는다: 장면이 열리면 스스로 붙고, 유닛의 머리 위 HP 바(그림)만 읽는다. 시뮬은 모른다.
//  - 평소 → 맞으면 잠깐 찡그림 → 체력이 낮으면 힘든 얼굴 → 쓰러지면 감은 눈 · 상대편이 모두 쓰러지면 웃음. 다시 하기로 일어서면 처음으로.
//  - 막기 · 패링 같은 사건에는 반응하지 않는다(사건의 통로가 밖에 열려 있지 않다 — 제제 2026-12-09 «체력만 읽어서 바꾼다»).
//  - 초상화는 뒤에서(다른 실) 미리 얹어 두고 그림만 갈아 끼운다 — 싸움이 멈칫하지 않게.
//  - 얼굴은 기사마다 제 것(looks.json — PortraitLookTable) · 표에 없는 기사는 나눠 쓰는 얼굴. 편성 화면이 떠 있는 동안에는 칸을 띄우지 않고 고른 기사의 얼굴만 미리 얹는다.
using System;
using System.Collections;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

using Battles;
using Battles.Setup;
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
        private const float SelectionCheckSeconds = 0.2f;    // 편성 화면에서 고른 기사가 바뀌었나 보는 간격
        private const int MaxWorkers = 3;                // 뒤에서 얹는 일꾼 수(일꾼마다 얹는 동안 큰 그림 약 160MB를 돌려 쓴다)
        private const int MaxPhoneWorkers = 2;           // ⚑ 휴대폰은 메모리가 적어 하나 덜 세운다
        private const int Small = PortraitComposer.N / 2;   // 띄우는 그림은 반으로 줄여 둔다(메모리)

        private enum Face { Normal = 0, Hurt = 1, Weak = 2, Down = 3, Win = 4 }
        private static readonly string[] FaceExpression = { null, "화남3", "슬픔3", "슬픔4", "기쁨4" };
        private static readonly Color AllyColor = new Color(0.25f, 0.55f, 1f, 1f), EnemyColor = new Color(0.95f, 0.25f, 0.25f, 1f);
        private static readonly int[] AllyTeam = { 64, 140, 255 }, EnemyTeam = { 242, 64, 64 }, AllyBack = { 44, 56, 84 }, EnemyBack = { 84, 48, 48 };

        private sealed class Slot
        {
            public Character Character; public BattleTeam Team; public string Look;
            public Transform Bar, Fill; public float FullScale; public bool Seen, Down;
            public float Ratio = 1f, HurtUntil;
            public readonly Texture2D[] Textures = new Texture2D[5];
            public RectTransform Root; public RawImage Image; public RectTransform BarFill; public Face Shown = (Face)(-1);
        }

        private struct Done { public string Look; public BattleTeam Team; public Face Face; public byte[] Pixels; public string Error; }

        private static PortraitBattleHud current;
        // 얹어 둔 얼굴(장면을 다시 읽어도 남는다): 편성 화면이 떠 있는 동안 얹은 것을 전투가 이어 쓰고, 다음 판은 다시 얹지 않는다.
        // 한 장 약 0.4MB — 한 기사의 표정 다섯이 약 2MB(지금 고를 수 있는 열여덟을 모두 한 번씩 써 보면 적까지 약 41MB).
        private static readonly ConcurrentDictionary<(string Look, BattleTeam Team, Face Face), byte[]> faces = new ConcurrentDictionary<(string Look, BattleTeam Team, Face Face), byte[]>();
        private readonly List<Slot> slots = new List<Slot>();
        private readonly ConcurrentQueue<Done> done = new ConcurrentQueue<Done>();
        private readonly ConcurrentQueue<(string Look, BattleTeam Team, int Faces)> jobs = new ConcurrentQueue<(string Look, BattleTeam Team, int Faces)>();     // 아직 얹지 않은 얼굴(일꾼이 하나씩 가져간다 · Faces = 앞에서부터 몇 표정)
        private readonly HashSet<(string Look, BattleTeam Team)> requested = new HashSet<(string Look, BattleTeam Team)>();
        private PortraitLookTable lookTable = PortraitLookTable.Empty;
        private string manifest; private Dictionary<string, byte[]> blobs;      // 파츠 묶음(얹을 것이 생겼을 때 한 번 읽는다)
        private int workers; private float nextSelectionCheck;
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

        /// <summary>얼굴 이름(PortraitLooks.Assign)의 생김새에 편의 색을 입힌다.</summary>
        public static PortraitSpec SpecFor(string look, BattleTeam team, PortraitLookTable table)
        {
            PortraitSpec s = PortraitLooks.MakeSpec(look, table);
            s.Clothes = true;
            s.TeamColor = team == BattleTeam.Ally ? AllyTeam : EnemyTeam; s.Background = team == BattleTeam.Ally ? AllyBack : EnemyBack;
            return s;
        }

        private static PortraitLookTable LoadLooks()
        {
            var asset = Resources.Load<TextAsset>(PortraitLookTable.ResourcePath);
            try
            {
                PortraitLookTable table = PortraitLookTable.FromJson(asset != null ? asset.text : null);
                if (table.Problems.Count > 0) Debug.LogWarning("[초상화] 생김새 표에서 뺀 줄: " + string.Join(" · ", table.Problems));
                return table;
            }
            catch (Newtonsoft.Json.JsonException e)
            {
                Debug.LogError("[초상화] 생김새 표(looks.json)를 읽지 못해 나눠 쓰는 얼굴만 씁니다: " + e.Message);
                return PortraitLookTable.Empty;
            }
        }

        private IEnumerator Start()
        {
            current = this; lookTable = LoadLooks();
            yield return null; yield return null;         // 전투 쪽이 Start 에서 캐릭터를 모은 뒤에
            var found = new List<Character>(FindObjectsByType<Character>(FindObjectsSortMode.None));
            found.RemoveAll(c => c == null || !c.gameObject.activeInHierarchy);
            found.Sort((a, b) =>             // 편끼리 · 위에서 아래로(화면에 선 차례대로)
            {
                int t = a.BattleTeam.CompareTo(b.BattleTeam); if (t != 0) return t;
                int y = b.transform.position.y.CompareTo(a.transform.position.y); return y != 0 ? y : string.CompareOrdinal(a.name, b.name);
            });
            if (found.Count == 0 || BattleSetupFlow.IsShowingSetup) yield break;      // 편성 화면이 떠 있으면 칸은 만들지 않는다(고른 기사는 Update 가 본다)

            var canvasObject = new GameObject("Canvas", typeof(Canvas), typeof(CanvasScaler));
            canvasObject.transform.SetParent(transform, false);
            var canvas = canvasObject.GetComponent<Canvas>(); canvas.renderMode = RenderMode.ScreenSpaceOverlay; canvas.sortingOrder = 50;
            var scaler = canvasObject.GetComponent<CanvasScaler>(); scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1280, 720); scaler.matchWidthOrHeight = 1f;
            Transform safeArea = ScreenSafeArea.Create(canvasObject.transform);         // 카메라 구멍 안쪽에서부터

            string[] looks = PortraitLooks.Assign(found.ConvertAll(IdOf), lookTable);
            int allies = 0, enemies = 0;
            for (int i = 0; i < found.Count; i++)
            {
                var slot = new Slot { Character = found[i], Team = found[i].BattleTeam, Look = looks[i] };
                bool ally = slot.Team == BattleTeam.Ally; int row = ally ? allies++ : enemies++;
                Build(slot, safeArea, ally, row);
                slots.Add(slot);
            }
            // 고르자마자 시작했으면 평소 얼굴부터 모두 채운다(표정까지 차례로 얹으면 마지막 기사의 칸이 몇 초 동안 빈다).
            foreach (Slot s in slots) if (!faces.ContainsKey((s.Look, s.Team, Face.Normal))) jobs.Enqueue((s.Look, s.Team, 1));
            foreach (Slot s in slots) Request(s.Look, s.Team);
        }

        private static string IdOf(Character character) { return string.IsNullOrEmpty(character.DataId) ? character.name : character.DataId; }

        // 편성 화면에서: 고른 기사와 적의 얼굴을 전투에서와 똑같이 정해 미리 얹는다.
        private void RequestSelected()
        {
            BattleSetupSelection selection = BattleSetupFlow.Selection;
            if (selection == null) return;
            var ids = new List<string>();
            foreach (BattleSetupSlot slot in selection.Allies) ids.Add(slot.DataId);
            int allies = ids.Count;
            foreach (Character c in FindObjectsByType<Character>(FindObjectsSortMode.None)) if (c.BattleTeam == BattleTeam.Enemy) ids.Add(IdOf(c));
            string[] looks = PortraitLooks.Assign(ids, lookTable);
            for (int i = 0; i < looks.Length; i++) Request(looks[i], i < allies ? BattleTeam.Ally : BattleTeam.Enemy);
        }

        /// <summary>그 얼굴의 표정 다섯을 쓸 수 있게 한다 — 이미 얹어 둔 것은 바로, 없는 것은 뒤에서 얹는다.</summary>
        private void Request(string look, BattleTeam team)
        {
            if (!requested.Add((look, team))) return;
            bool isReady = true;
            for (int f = 0; f < FaceExpression.Length; f++) isReady &= faces.ContainsKey((look, team, (Face)f));
            if (!isReady) { jobs.Enqueue((look, team, FaceExpression.Length)); return; }
            for (int f = 0; f < FaceExpression.Length; f++) done.Enqueue(new Done { Look = look, Team = team, Face = (Face)f, Pixels = faces[(look, team, (Face)f)] });
        }

        // 얹을 것이 남아 있으면 일꾼을 세운다(할 일이 없어진 일꾼은 스스로 물러나 큰 그림을 놓아준다).
        private void RunWorkers()
        {
            if (jobs.IsEmpty) return;
            if (blobs == null)          // 파츠 묶음은 여기(주 실)에서 읽어 두고, 얹기는 뒤에서 한다.
            {
                manifest = Resources.Load<TextAsset>("Portrait/manifest").text;
                blobs = new Dictionary<string, byte[]> { { "hair", Resources.Load<TextAsset>("Portrait/parts_hair").bytes }, { "face", Resources.Load<TextAsset>("Portrait/parts_face").bytes } };
                cancel = new CancellationTokenSource();
            }
            CancellationToken token = cancel.Token;
            int wanted = Mathf.Min(Mathf.Clamp(SystemInfo.processorCount - 1, 1, UnityEngine.Device.Application.isMobilePlatform ? MaxPhoneWorkers : MaxWorkers), Volatile.Read(ref workers) + jobs.Count);
            while (Volatile.Read(ref workers) < wanted) { Interlocked.Increment(ref workers); Task.Run(() => ComposeJobs(token)); }
        }

        // 뒤에서: 얼굴 하나를 가져와 평소 얼굴부터 표정 다섯을 잇달아 얹는다(같은 인물은 바뀌지 않는 층을 다시 쓰므로 빠르다). 이미 얹어 둔 것은 그대로 쓴다.
        private void ComposeJobs(CancellationToken token)
        {
            try
            {
                PortraitComposer composer = null;
                while (!token.IsCancellationRequested && jobs.TryDequeue(out var job))
                {
                    try
                    {
                        for (int f = 0; f < job.Faces && !token.IsCancellationRequested; f++)
                        {
                            if (!faces.TryGetValue((job.Look, job.Team, (Face)f), out byte[] pixels))
                            {
                                composer ??= new PortraitComposer(new PartStore(manifest, b => blobs[b]));
                                faces[(job.Look, job.Team, (Face)f)] = pixels = ComposeOne(composer, SpecFor(job.Look, job.Team, lookTable), (Face)f);
                            }
                            done.Enqueue(new Done { Look = job.Look, Team = job.Team, Face = (Face)f, Pixels = pixels });
                        }
                    }
                    catch (Exception e) { composer = null; done.Enqueue(new Done { Error = job.Look + " — " + e }); }       // 그 기사만 빈 칸으로 두고 이어 간다
                }
            }
            finally { Interlocked.Decrement(ref workers); }
        }

        private static byte[] ComposeOne(PortraitComposer composer, PortraitSpec spec, Face face)
        {
            spec.Expression = FaceExpression[(int)face];
            if (spec.Expression != null) spec.Mouth = null;         // 입 생김새는 평소 얼굴에서만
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
            if (BattleSetupFlow.IsShowingSetup && Time.unscaledTime >= nextSelectionCheck) { nextSelectionCheck = Time.unscaledTime + SelectionCheckSeconds; RequestSelected(); }
            RunWorkers();

            Done d;
            while (done.TryDequeue(out d))
            {
                if (d.Error != null) { Debug.LogError("[초상화] 얹기 실패: " + d.Error); continue; }
                foreach (Slot s in slots)
                {
                    if (s.Look != d.Look || s.Team != d.Team || s.Textures[(int)d.Face] != null) continue;
                    var t = new Texture2D(Small, Small, TextureFormat.RGBA32, true) { filterMode = FilterMode.Trilinear, wrapMode = TextureWrapMode.Clamp };
                    t.SetPixelData(d.Pixels, 0); t.Apply(true, true);
                    s.Textures[(int)d.Face] = t; s.Shown = (Face)(-1);
                }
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
