// 초상화 한 장을 장면에 띄우고 표정 · 인물을 바꿔 본다(시험 장면용 — Assets/Portrait/Scenes/PortraitTest.unity).
// 파츠 묶음은 Resources/Portrait에서 읽고, 얹기는 PortraitComposer가 한다. 편집기에서 장면을 열기만 해도 한 장이 뜬다.
using UnityEngine;

namespace Epos.Portrait
{
    [ExecuteAlways]
    [RequireComponent(typeof(SpriteRenderer))]
    public sealed class PortraitView : MonoBehaviour
    {
        [Tooltip("본보기 인물(가 · 나 · 다 · 라)")] public int preset;
        [Tooltip("표정의 차례(0 = 평소 얼굴, 1부터 공용 표정 39)")] public int expression = 1;

        private static PartStore store;
        private PortraitComposer composer;
        private Texture2D texture;
        private Sprite sprite;
        private float lastMs;

        public static PartStore Store
        {
            get
            {
                if (store == null)
                    store = new PartStore(Resources.Load<TextAsset>("Portrait/manifest").text, b => Resources.Load<TextAsset>("Portrait/parts_" + b).bytes);
                return store;
            }
        }

        /// <summary>얹은 그림(줄이 위에서 아래로)을 유니티 텍스처(줄이 아래에서 위로)에 옮긴다.</summary>
        public static void Fill(Texture2D target, Img img)
        {
            var px = new Color32[img.W * img.H];
            for (int y = 0; y < img.H; y++)
                for (int x = 0; x < img.W; x++)
                {
                    int s = (y * img.W + x) * 4;
                    px[(img.H - 1 - y) * img.W + x] = new Color32(img.D[s], img.D[s + 1], img.D[s + 2], img.D[s + 3]);
                }
            target.SetPixels32(px); target.Apply(false);
        }

        public string ExpressionName { get { return expression <= 0 ? null : PortraitExpressions.Names[(expression - 1) % PortraitExpressions.Names.Length]; } }
        public string PresetName { get { return PortraitPresets.Names[((preset % PortraitPresets.Names.Length) + PortraitPresets.Names.Length) % PortraitPresets.Names.Length]; } }

        private void OnEnable() { Refresh(); }

        private void OnDisable()
        {
            if (sprite != null) DestroyImmediate(sprite);
            if (texture != null) DestroyImmediate(texture);
            sprite = null; texture = null;
        }

        public void Refresh()
        {
            if (composer == null) composer = new PortraitComposer(Store);
            PortraitSpec spec = PortraitPresets.Make(PresetName); spec.Expression = ExpressionName;
            var watch = System.Diagnostics.Stopwatch.StartNew();
            Img img = composer.Compose(spec);
            lastMs = watch.ElapsedMilliseconds;
            if (texture == null)
            {
                texture = new Texture2D(img.W, img.H, TextureFormat.RGBA32, false) { filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp, hideFlags = HideFlags.HideAndDontSave };
                sprite = Sprite.Create(texture, new Rect(0, 0, img.W, img.H), new Vector2(0.5f, 0.5f), 100f);
                sprite.hideFlags = HideFlags.HideAndDontSave;
            }
            Fill(texture, img);
            GetComponent<SpriteRenderer>().sprite = sprite;
        }

        private void Step(int presetBy, int expressionBy)
        {
            int count = PortraitExpressions.Names.Length + 1;
            preset = ((preset + presetBy) % PortraitPresets.Names.Length + PortraitPresets.Names.Length) % PortraitPresets.Names.Length;
            expression = ((expression + expressionBy) % count + count) % count;
            Refresh();
        }

        private void OnGUI()
        {
            if (!Application.isPlaying) return;
            float k = Screen.height / 720f; GUI.matrix = Matrix4x4.Scale(new Vector3(k, k, 1));
            float w = Screen.width / k;
            var big = new GUIStyle(GUI.skin.button) { fontSize = 28 }; var label = new GUIStyle(GUI.skin.label) { fontSize = 28, alignment = TextAnchor.MiddleCenter };
            if (GUI.Button(new Rect(20, 620, 120, 80), "◀", big)) Step(0, -1);
            GUI.Label(new Rect(140, 620, 260, 80), "표정: " + (ExpressionName ?? "평소"), label);
            if (GUI.Button(new Rect(400, 620, 120, 80), "▶", big)) Step(0, 1);
            if (GUI.Button(new Rect(w - 300, 620, 280, 80), "인물: " + PresetName + " ▶", big)) Step(1, 0);
            GUI.Label(new Rect(w - 300, 20, 280, 40), "얹는 데 " + lastMs.ToString("0") + "ms", new GUIStyle(GUI.skin.label) { fontSize = 20, alignment = TextAnchor.MiddleRight });
        }
    }
}
