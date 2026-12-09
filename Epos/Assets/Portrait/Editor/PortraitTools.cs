// 초상화 시험 장면을 만들고(BuildScene), 얹은 그림을 파일로 남긴다(Dump — 바깥 도구의 결과와 견주는 검수용).
// 쓰는 법: Unity -batchmode -projectPath <프로젝트> -executeMethod Epos.Portrait.EditorTools.PortraitTools.BuildScene
//          Unity -batchmode -projectPath <프로젝트> -executeMethod Epos.Portrait.EditorTools.PortraitTools.Dump -portraitOut /절대/경로
using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace Epos.Portrait.EditorTools
{
    public static class PortraitTools
    {
        private const string ScenePath = "Assets/Portrait/Scenes/PortraitTest.unity";
        private const string MaterialPath = "Assets/Portrait/Scenes/PortraitUnlit.mat";

        [MenuItem("Epos/초상화/시험 장면 다시 만들기")]
        public static void BuildSceneMenu() { Build(); }

        [MenuItem("Epos/초상화/3대3 전투 장면 열기")]
        public static void OpenBattleScene() { if (EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) EditorSceneManager.OpenScene("Assets/1_Scenes/Battle3v3Scene.unity"); }

        [MenuItem("Epos/초상화/초상화 시험 장면 열기")]
        public static void OpenTestScene() { if (EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) EditorSceneManager.OpenScene("Assets/Portrait/Scenes/PortraitTest.unity"); }

        public static void BuildScene()
        {
            try { Build(); EditorApplication.Exit(0); }
            catch (Exception error) { Debug.LogError("[Portrait] 장면 만들기 실패: " + error); EditorApplication.Exit(1); }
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
            camera.orthographic = true; camera.orthographicSize = 4.2f; camera.clearFlags = CameraClearFlags.SolidColor; camera.backgroundColor = new Color(0.16f, 0.16f, 0.19f);
            cameraObject.transform.position = new Vector3(0, -0.6f, -10);
            var portrait = new GameObject("Portrait");
            portrait.AddComponent<SpriteRenderer>().sharedMaterial = material;
            portrait.AddComponent<PortraitView>();
            EditorSceneManager.SaveScene(scene, ScenePath);
            AssetDatabase.SaveAssets();
            Debug.Log("[Portrait] 장면 저장: " + ScenePath);
        }

        public static void Dump()
        {
            try
            {
                string output = null; string[] args = Environment.GetCommandLineArgs();
                for (int i = 0; i < args.Length - 1; i++) if (args[i] == "-portraitOut") output = args[i + 1];
                if (string.IsNullOrEmpty(output)) throw new ArgumentException("-portraitOut 이 필요합니다.");
                Directory.CreateDirectory(output);
                var composer = new PortraitComposer(PortraitView.Store); var watch = System.Diagnostics.Stopwatch.StartNew(); int count = 0;
                foreach (string preset in PortraitPresets.Names)
                {
                    var names = new System.Collections.Generic.List<string>(PortraitExpressions.Names) { null };
                    foreach (string expression in names)
                    {
                        PortraitSpec spec = PortraitPresets.Make(preset); spec.Expression = expression;
                        if (expression == null && preset == "라") spec.Mouth = "도톰한입";
                        Img img = composer.Compose(spec); var rgb = new byte[img.W * img.H * 3];
                        for (int i = 0; i < img.W * img.H; i++) { rgb[i * 3] = img.D[i * 4]; rgb[i * 3 + 1] = img.D[i * 4 + 1]; rgb[i * 3 + 2] = img.D[i * 4 + 2]; }
                        File.WriteAllBytes(Path.Combine(output, preset + "-" + (expression ?? "평소") + ".rgb"), rgb); count++;
                    }
                }
                Debug.Log("[Portrait] " + count + "장 · 한 장에 " + watch.ElapsedMilliseconds / count + "ms");
                EditorApplication.Exit(0);
            }
            catch (Exception error) { Debug.LogError("[Portrait] 실패: " + error); EditorApplication.Exit(1); }
        }
    }
}
