// 싸움 유닛(SD 점 그림) 하나를 파츠 여섯으로 세우고 숨쉬게 한다(시험 장면용 — Assets/SdUnit/Scenes/SdUnitTest.unity).
// 자리와 동작의 셈은 SdRig(순수 코드)가 하고, 여기서는 그림을 읽어 그 자리에 놓기만 한다. 파츠 그림은 Resources/SdUnit/<인물>/ 의 PNG(.bytes).
using UnityEngine;

namespace Epos.SdUnit
{
    [ExecuteAlways]
    public sealed class SdUnitView : MonoBehaviour
    {
        [Tooltip("파츠 그림 폴더(Resources/SdUnit/ 아래)")] public string character = "Radia";
        [Tooltip("몸 그림 이름 — body2 = 머리 2 : 몸 1 · body3 = 머리 3 : 몸 1")] public string body = "body2";
        [Tooltip("그림의 점 한 칸이 장면에서 차지하는 길이")] public float pixelSize = 0.3f;
        [Tooltip("그림에 쓸 재질(비우면 기본)")] public Material material;

        private static readonly string[] PartFiles = { null, "head", "sword", "hand", "hand", "shield" };
        private readonly Transform[] parts = new Transform[SdRig.PartCount];
        private readonly Texture2D[] textures = new Texture2D[SdRig.PartCount];
        private readonly Sprite[] sprites = new Sprite[SdRig.PartCount];
        private SdSizes sizes;
        private int shownBeat = int.MinValue;
        private float startTime;
        private string builtKey;

        private string Key { get { return character + "/" + body + "/" + pixelSize; } }

        public SdSizes Sizes { get { return sizes; } }

        public static Texture2D LoadPart(string character, string name)
        {
            var asset = Resources.Load<TextAsset>("SdUnit/" + character + "/" + name);
            if (asset == null) return null;
            var texture = new Texture2D(2, 2, TextureFormat.RGBA32, false) { filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp, hideFlags = HideFlags.HideAndDontSave };
            texture.LoadImage(asset.bytes, false);
            return texture;
        }

        public static SdSizes LoadSizes(string character, string body)
        {
            var s = new SdSizes();
            Texture2D t;
            t = LoadPart(character, "head"); s.HeadW = t.width; s.HeadH = t.height; DestroyImmediate(t);
            t = LoadPart(character, body); s.BodyW = t.width; s.BodyH = t.height; DestroyImmediate(t);
            t = LoadPart(character, "hand"); s.HandW = t.width; s.HandH = t.height; DestroyImmediate(t);
            t = LoadPart(character, "sword"); s.SwordW = t.width; s.SwordH = t.height; DestroyImmediate(t);
            t = LoadPart(character, "shield"); s.ShieldW = t.width; s.ShieldH = t.height; DestroyImmediate(t);
            return s;
        }

        private void OnEnable() { Build(); startTime = Application.isPlaying ? Time.time : 0f; }
        private void OnDisable() { Clear(); }

        private void Clear()
        {
            for (int i = 0; i < SdRig.PartCount; i++)
            {
                if (parts[i] != null) DestroyImmediate(parts[i].gameObject);
                if (sprites[i] != null) DestroyImmediate(sprites[i]);
                if (textures[i] != null) DestroyImmediate(textures[i]);
                parts[i] = null; sprites[i] = null; textures[i] = null;
            }
            shownBeat = int.MinValue;
        }

        private void Build()
        {
            Clear();
            builtKey = Key;
            for (int i = 0; i < SdRig.PartCount; i++)
            {
                string file = i == (int)SdPart.Body ? body : PartFiles[i];
                Texture2D texture = LoadPart(character, file);
                if (texture == null) { Debug.LogWarning("[SdUnit] 파츠 그림이 없습니다: " + character + "/" + file); Clear(); return; }
                textures[i] = texture;
                sprites[i] = Sprite.Create(texture, new Rect(0, 0, texture.width, texture.height), Vector2.zero, 1f, 0, SpriteMeshType.FullRect);
                sprites[i].hideFlags = HideFlags.HideAndDontSave;
                var child = new GameObject(((SdPart)i).ToString()) { hideFlags = HideFlags.DontSave };
                child.transform.SetParent(transform, false);
                var renderer = child.AddComponent<SpriteRenderer>();
                renderer.sprite = sprites[i];
                if (material != null) renderer.sharedMaterial = material;
                parts[i] = child.transform;
            }
            sizes = new SdSizes
            {
                BodyW = textures[0].width, BodyH = textures[0].height, HeadW = textures[1].width, HeadH = textures[1].height,
                SwordW = textures[2].width, SwordH = textures[2].height, HandW = textures[3].width, HandH = textures[3].height,
                ShieldW = textures[5].width, ShieldH = textures[5].height,
            };
            Show(0);
        }

        private void Show(int beat)
        {
            if (parts[0] == null) return;
            shownBeat = beat;
            SdPlace[] places = SdRig.Layout(sizes, SdRig.Idle(beat));
            for (int i = 0; i < SdRig.PartCount; i++)
            {
                parts[i].localPosition = new Vector3(places[i].X * pixelSize, places[i].Y * pixelSize, 0f);
                parts[i].localScale = new Vector3(pixelSize, pixelSize, 1f);
                parts[i].GetComponent<SpriteRenderer>().sortingOrder = places[i].Order;
            }
        }

        private void Update()
        {
            if (builtKey != Key) Build();   // 값이 바뀌면(편집기에서 고치거나 코드로 넣으면) 다시 세운다
            if (parts[0] == null) return;
            int beat = Application.isPlaying ? SdRig.BeatAt(Time.time - startTime) : 0;
            if (beat != shownBeat) Show(beat);
        }
    }
}
