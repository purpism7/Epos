using UnityEngine;
using UnityEngine.SceneManagement;

using Common;
using Managers;

namespace Battles.Setup
{
    /// <summary>
    /// 3대3 장면의 «편성 → 전투 → 결과 → 편성» 흐름.
    /// 장면을 열면 편성 화면이 먼저 뜨고 전투는 차리지 않는다(GameManager 가 IsShowingSetup 을 본다).
    /// «전투 시작» = 고른 편성을 들고 장면을 다시 읽는다 → 읽은 직후(다른 것이 Start 하기 전) 고른 기사를 세운다 → 전투가 평소대로 모아 싸운다.
    /// 결과에서 «편성 바꾸기» = 고른 것을 그대로 들고 장면을 다시 읽어 편성 화면으로.
    /// 장면을 통째로 다시 읽으므로 전투 · 표현 쪽은 편성을 몰라도 된다(성향은 BattleDispositionOverride 로만 넘긴다).
    /// </summary>
    public static class BattleSetupFlow
    {
        /// <summary>편성 화면을 띄우는 장면 ⚑(지금은 3대3 장면 하나).</summary>
        public const string SceneName = "Battle3v3Scene";

        private static BattleSetupSelection _selection = null;
        private static bool _isStartRequested = false;
        private static int _handledSceneHandle = 0;

        /// <summary>지금 편성 화면이 떠 있어 전투를 차리지 않는 중이면 true.</summary>
        public static bool IsShowingSetup { get; private set; }

        /// <summary>지금 장면이 편성 흐름을 쓰는 장면이면 true(결과 창의 «편성 바꾸기»).</summary>
        public static bool IsSetupScene => SceneManager.GetActiveScene().name == SceneName;

        /// <summary>지금 들고 있는 편성(장면을 다시 읽어도 남는다). 편성 화면이 한 번도 뜨지 않았으면 null.</summary>
        public static BattleSetupSelection Selection => _selection;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]
        private static void ResetStatics()
        {
            _selection = null;
            _isStartRequested = false;
            _handledSceneHandle = 0;
            IsShowingSetup = false;
        }

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void Boot()
        {
            SceneManager.sceneLoaded -= OnSceneLoaded;
            SceneManager.sceneLoaded += OnSceneLoaded;
            Handle(SceneManager.GetActiveScene());
        }

        private static void OnSceneLoaded(UnityEngine.SceneManagement.Scene scene, LoadSceneMode mode) => Handle(scene);

        // 장면을 읽은 직후(그 장면의 Start 보다 먼저) 한 번.
        private static void Handle(UnityEngine.SceneManagement.Scene scene)
        {
            if (scene.name != SceneName || scene.handle == _handledSceneHandle)
                return;

            _handledSceneHandle = scene.handle;
            var data = BattleSetupSpawner.LoadData();

            if (_isStartRequested && _selection != null)
            {
                _isStartRequested = false;
                IsShowingSetup = false;
                BattleSetupSpawner.Apply(scene, _selection, data);
                EnsureGameManager();
                return;
            }

            _isStartRequested = false;
            IsShowingSetup = true;
            _selection ??= BattleSetupSpawner.ReadDefault(scene, data);
            var gameManager = EnsureGameManager();

            var screen = new GameObject("BattleSetupScreen").AddComponent<BattleSetupScreen>();
            SceneManager.MoveGameObjectToScene(screen.gameObject, scene);
            screen.Open(_selection, BattleSetupSpawner.BuildRoster(scene, data), BattleSetupSpawner.ReadEnemies(scene, data),
                data, gameManager != null ? gameManager.BattleResultFont : null, StartBattle,
                new BattleSetupForecaster(scene, data, gameManager != null ? gameManager.BattleRules : null));
        }

        /// <summary>고른 편성으로 싸운다(장면을 다시 읽는다).</summary>
        public static void StartBattle()
        {
            if (_selection == null || _selection.Allies.Count == 0)
                return;

            _isStartRequested = true;
            ReloadActiveScene();
        }

        /// <summary>편성 화면으로 돌아간다(고른 것은 그대로 · 장면을 다시 읽는다).</summary>
        public static void OpenSetup()
        {
            _isStartRequested = false;
            ReloadActiveScene();
        }

        // 장면을 다시 읽으면 장면에 있던 GameManager 도 함께 사라지므로 처음 실행 때처럼 다시 만든다.
        private static GameManager EnsureGameManager()
        {
            GameInitializer.OnBeforeSceneStart();
            return Object.FindAnyObjectByType<GameManager>();
        }

        private static void ReloadActiveScene()
        {
            var scene = SceneManager.GetActiveScene();
            if (scene.buildIndex >= 0)
            {
                SceneManager.LoadScene(scene.buildIndex);
                return;
            }

#if UNITY_EDITOR
            // 빌드 목록에 없는 장면은 에디터에서만 경로로 다시 읽는다. 빌드에서 쓰려면 빌드 목록에 넣어야 한다(3대3 장면은 들어 있다).
            UnityEditor.SceneManagement.EditorSceneManager.LoadSceneInPlayMode(scene.path, new LoadSceneParameters(LoadSceneMode.Single));
#else
            SceneManager.LoadScene(scene.name);
#endif
        }
    }
}
