// 장면을 화면 없이 열어 카메라가 보는 모습을 그림 파일로 남긴다(검수용 · 장면은 저장하지 않는다).
// 쓰는 법: Unity -batchmode -projectPath <프로젝트> -executeMethod Epos.EditorTools.SceneShot.Run
//          -shotScene Assets/1_Scenes/Battle3v3Scene.unity -shotOut /절대/경로/out.png [-shotW 1280] [-shotH 720]
using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace Epos.EditorTools
{
    public static class SceneShot
    {
        public static void Run()
        {
            try
            {
                string scene = Arg("-shotScene", null);
                string output = Arg("-shotOut", null);
                int width = int.Parse(Arg("-shotW", "1280"));
                int height = int.Parse(Arg("-shotH", "720"));
                if (string.IsNullOrEmpty(scene) || string.IsNullOrEmpty(output))
                    throw new ArgumentException("-shotScene 과 -shotOut 이 필요합니다.");

                EditorSceneManager.OpenScene(scene, OpenSceneMode.Single);
                Camera camera = Camera.main;
                if (camera == null)
                {
                    var cameras = UnityEngine.Object.FindObjectsByType<Camera>(FindObjectsSortMode.None);
                    if (cameras.Length == 0) throw new InvalidOperationException("장면에 카메라가 없습니다: " + scene);
                    camera = cameras[0];
                }

                var target = new RenderTexture(width, height, 24, RenderTextureFormat.ARGB32);
                RenderTexture previousTarget = camera.targetTexture;
                RenderTexture previousActive = RenderTexture.active;
                camera.targetTexture = target;
                camera.Render();
                RenderTexture.active = target;
                var image = new Texture2D(width, height, TextureFormat.RGB24, false);
                image.ReadPixels(new Rect(0, 0, width, height), 0, 0);
                image.Apply();
                camera.targetTexture = previousTarget;
                RenderTexture.active = previousActive;

                Directory.CreateDirectory(Path.GetDirectoryName(output));
                File.WriteAllBytes(output, image.EncodeToPNG());
                Debug.Log("[SceneShot] 저장: " + output + " 카메라: " + camera.name + " 원근 없음: " + camera.orthographic);
                EditorApplication.Exit(0);
            }
            catch (Exception error)
            {
                Debug.LogError("[SceneShot] 실패: " + error);
                EditorApplication.Exit(1);
            }
        }

        private static string Arg(string name, string fallback)
        {
            string[] args = Environment.GetCommandLineArgs();
            for (int i = 0; i < args.Length - 1; i++)
                if (args[i] == name) return args[i + 1];
            return fallback;
        }
    }
}
