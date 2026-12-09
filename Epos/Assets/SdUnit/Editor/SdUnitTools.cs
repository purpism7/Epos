// 싸움 유닛(SD 점 그림) 시험 장면을 만든다 — 두 비율(머리 2 : 몸 1 · 머리 3 : 몸 1)을 크게 한 쌍, 전투 화면 크기로 한 쌍 나란히 세운다.
// 쓰는 법: 메뉴 Epos → SD 유닛 → 시험 장면 다시 만들기
//          Unity -batchmode -projectPath <프로젝트> -executeMethod Epos.SdUnit.EditorTools.SdUnitTools.BuildScene
using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace Epos.SdUnit.EditorTools
{
    public static class SdUnitTools
    {
        private const string ScenePath = "Assets/SdUnit/Scenes/SdUnitTest.unity";
        private const string MaterialPath = "Assets/SdUnit/Scenes/SdUnitUnlit.mat";

        [MenuItem("Epos/SD 유닛/시험 장면 다시 만들기")]
        public static void BuildSceneMenu()
        {
            if (EditorApplication.isPlaying) { Debug.LogWarning("[SdUnit] 재생을 멈춘 뒤에 다시 만드세요."); return; }
            if (EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) Build();
        }

        [MenuItem("Epos/SD 유닛/시험 장면 열기")]
        public static void OpenTestScene() { if (EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) EditorSceneManager.OpenScene(ScenePath); }

        public static void BuildScene()
        {
            try { Build(); EditorApplication.Exit(0); }
            catch (Exception error) { Debug.LogError("[SdUnit] 장면 만들기 실패: " + error); EditorApplication.Exit(1); }
        }

        private static void Build()
        {
            Directory.CreateDirectory(Path.GetDirectoryName(ScenePath));
            var material = AssetDatabase.LoadAssetAtPath<Material>(MaterialPath);
            if (material == null)
            {
                Shader shader = Shader.Find("Universal Render Pipeline/2D/Sprite-Unlit-Default") ?? Shader.Find("Sprites/Default");
                material = new Material(shader); AssetDatabase.CreateAsset(material, MaterialPath);
            }
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var cameraObject = new GameObject("Main Camera") { tag = "MainCamera" };
            var camera = cameraObject.AddComponent<Camera>();
            // 전투 장면(Battle3v3Scene)과 같은 카메라 크기 · 비슷한 바닥색 — 같은 화면 넓이에서 크기를 견주려고.
            camera.orthographic = true; camera.orthographicSize = 20f; camera.clearFlags = CameraClearFlags.SolidColor; camera.backgroundColor = new Color(0.24f, 0.39f, 0.27f);
            cameraObject.transform.position = new Vector3(0, 0, -10);

            Unit("큰것-머리2몸1", "body2", 0.5f, new Vector3(-22f, -10f, 0f), material);
            Unit("큰것-머리3몸1", "body3", 0.5f, new Vector3(4f, -10f, 0f), material);
            Unit("전투크기-머리2몸1", "body2", 0.11f, new Vector3(20f, -2f, 0f), material);
            Unit("전투크기-머리3몸1", "body3", 0.11f, new Vector3(29f, -2f, 0f), material);
            Label("2 : 1", new Vector3(-22f, -12f, 0f)); Label("3 : 1", new Vector3(4f, -12f, 0f));
            Label("2 : 1", new Vector3(20f, -4f, 0f)); Label("3 : 1", new Vector3(29f, -4f, 0f));

            EditorSceneManager.SaveScene(scene, ScenePath);
            AssetDatabase.SaveAssets();
            Debug.Log("[SdUnit] 장면 저장: " + ScenePath);
        }

        private static void Unit(string name, string body, float pixelSize, Vector3 position, Material material)
        {
            var unit = new GameObject(name);
            unit.transform.position = position;
            var view = unit.AddComponent<SdUnitView>();
            view.body = body; view.pixelSize = pixelSize; view.material = material;
            view.enabled = false; view.enabled = true;   // 값을 넣은 뒤에 다시 세운다
        }

        private static void Label(string text, Vector3 position)
        {
            var label = new GameObject("글-" + text);
            label.transform.position = position;
            var mesh = label.AddComponent<TextMesh>();
            Font font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            mesh.font = font; mesh.text = text; mesh.fontSize = 64; mesh.characterSize = 0.25f; mesh.anchor = TextAnchor.UpperCenter; mesh.color = Color.white;
            label.GetComponent<MeshRenderer>().sharedMaterial = font.material;
        }
    }
}
