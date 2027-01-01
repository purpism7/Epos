using System;
using TMPro;
using UnityEngine;

using Battles;
using Battles.HitFeel;
using Battles.Posture;
using Battles.Setup;
using Battles.Simulation;
using Characters.Data;
using Commons;
using GameStates;

namespace Managers
{
    public class GameManager : MonoEntity
    {
        private readonly CharacterManager _characterManager = new CharacterManager();
        private readonly CameraManager _cameraManager = new CameraManager();
        private readonly InputManager _inputManager = new InputManager();

        private readonly BattleManager _battleManager = new BattleManager();
        private readonly SurvivalMode _survivalMode = new SurvivalMode();
        private readonly BattleDamageNumbers _damageNumbers = new BattleDamageNumbers();
        private readonly BattleSpeechBubbles _speechBubbles = new BattleSpeechBubbles();
        private readonly BattleCameraFraming _battleCamera = new BattleCameraFraming();
        private readonly BattleOcclusionOutlines _occlusionOutlines = new BattleOcclusionOutlines();
        private readonly BattleRangedBolts _rangedBolts = new BattleRangedBolts();
        private readonly BattleUltimateVisuals _ultimateVisuals = new BattleUltimateVisuals();
        private readonly BattleUltimateCutIn _ultimateCutIn = new BattleUltimateCutIn();
        private readonly BattleDispositionPostures _dispositionPostures = new BattleDispositionPostures();
        private readonly BattlePolicyHud _policyHud = new BattlePolicyHud();
        private readonly BattleClock _clock = new BattleClock();
        private readonly BattleClockHud _clockHud = new BattleClockHud();
        private readonly BattleTeamHealthHud _teamHealthHud = new BattleTeamHealthHud();
        private readonly BattleSkillHud _skillHud = new BattleSkillHud();
        private readonly BattleDangerLine _dangerLine = new BattleDangerLine();
        private readonly BattleHitFeel _hitFeel = new BattleHitFeel();
        private readonly HitFeelPanel _hitFeelPanel = new HitFeelPanel();

        [Tooltip("전투 규칙 ⚑(임시값): 1초 틱 수 · 표적을 다시 고르는 주기 · 표적 점수(가중 · 여유). 플레이를 시작할 때 한 번 읽는다.")]
        [SerializeField] private BattleRulesSettings battleRules = new BattleRulesSettings();

        [Tooltip("타격 · 전투 불능 이벤트를 콘솔에 찍는다(HP UI 가 생기기 전 확인용). 이벤트마다 문자열을 만들므로 성능을 잴 때는 끈다.")]
        [SerializeField] private bool logBattleEvents = true;

        [Tooltip("판이 끝났을 때 띄우는 결과(승리 · 패배 · 무승부 · R 다시 하기)와 피해 숫자의 글꼴. 한글 글리프가 있어야 한다. 비우면 TMP 기본 글꼴(한글이 네모로 보일 수 있음).")]
        [SerializeField] private TMP_FontAsset battleResultFont = null;

        [Tooltip("까닭 말풍선 ⚑(판단이 읽히게 한 장 · 시험 A): 우리 기사의 판단이 바뀔 때 그 까닭을 성향의 말투로 짧게 띄운다. 끄면 띄우지 않는다. 플레이를 시작할 때 한 번 읽는다.")]
        [SerializeField] private bool showReasonSpeech = true;

        [Tooltip("싸움을 담는 카메라 ⚑: 기사끼리 맞붙는 판(양 편 모두 기사)이면 서 있는 유닛 모두를 한 화면에 담고 그 안에서 가까이 다가간다(얼마나 가까이는 아래 칸). 끄거나 몬스터 판이면 조종하는 기사를 따라가는 옛 카메라. 플레이를 시작할 때 한 번 읽는다.")]
        [SerializeField] private bool frameKnightBattle = true;

        [Tooltip("싸움을 담는 카메라가 가장 가까이 갔을 때 기사 키 ÷ 화면 세로 ⚑. 작을수록 멀리서 본다. 플레이 중에 바꾸면 바로 따라간다.")]
        [Range(0.08f, 0.3f)]
        [SerializeField] private float knightScreenShare = BattleCameraFraming.DefaultMaxUnitScreenShare;

        [Tooltip("가려진 기사 윤곽 ⚑(배운 원리 3-7): 앞에 선 유닛에 그림이 4분의 1 넘게 가려진 기사는 윤곽만 편 색으로 앞 기사 위에 비친다. 끄면 그리지 않는다. 플레이를 시작할 때 한 번 읽는다.")]
        [SerializeField] private bool showOcclusionOutlines = true;

        [Tooltip("가려진 기사 윤곽의 굵기 ⚑(화면 세로의 몫 — 0.006 = 720 줄 화면에서 약 4픽셀). 플레이 중에 바꾸면 바로 바뀐다.")]
        [Range(0.001f, 0.015f)]
        [SerializeField] private float occlusionOutlineWidth = BattleOcclusionOutlines.DefaultOutlineWidthShare;

        [Tooltip("성향 몸짓 ⚑(할 일 2-4 · 가장 싼 꼴): 보호 · 라인 고수 · 후방 유지 · 후퇴 거부 · 돌파 성향의 기사가 서 있을 때 버릇을, 걷기 시작할 때 첫 동작을 그림에만 얹는다. 플레이 중에 끄고 켜며 견줄 수 있다.")]
        [SerializeField] private bool showDispositionPostures = true;

        [Tooltip("타격감 ⚑(확정 원리 5절 — 궁극기 · 연계기 적중에만): 효과마다 끔 · 약 · 중 · 강. 플레이 중에 바꾸면 다음 적중부터 바로 바뀐다. 전투 결과에는 영향이 없다. 게임 안 조절 창(H)에서 고른 값이 이 기기에 남아 있으면 그 값이 여기를 덮는다(창의 «기본값으로»가 지운다).")]
        [SerializeField] private HitFeelSettings hitFeel = new HitFeelSettings();

        private GameState _gameState = null;

        /// <summary>결과 · 피해 숫자에 쓰는 한글 글꼴(편성 화면도 빌려 쓴다). 비었으면 null.</summary>
        public TMP_FontAsset BattleResultFont => battleResultFont;

        /// <summary>전투 규칙의 인스펙터 값(편성 화면의 예상이 진짜 판과 같은 규칙으로 셈한다).</summary>
        public BattleRulesSettings BattleRules => battleRules;

        private void Awake()
        {
            Debug.Log("GameManager Awake");
        }

        private void Start()
        {
            // 임시
            // GameInitializer 가 장면을 읽기 전에 만들기 때문에 Awake 에서는 장면 오브젝트가 아직 깨어나지 않아 비활성으로 보인다
            // (꺼진 캐릭터로 여겨 전투에 넣지 못하고, 자식 컴포넌트 찾기도 실패할 수 있다). 장면이 모두 깨어난 뒤인 Start 에서 초기화한다.
            // 편성 화면이 떠 있으면 전투를 차리지 않는다(«전투 시작»이 장면을 다시 읽어 고른 편성으로 차린다).
            if (BattleSetupFlow.IsShowingSetup)
                return;

            Initialize();
        }

        private void Initialize()
        {
            _characterManager?.Initialize();
            _inputManager?.Initialize(_characterManager);
            _cameraManager?.Initialize(_characterManager);
            
            var rulesSettings = battleRules ?? new BattleRulesSettings();
            _battleManager?.Initialize(_characterManager, rulesSettings.ToBattleRules(), rulesSettings.ToTargetScoreRules(),
                rulesSettings.ToHeavyAttackRules(), rulesSettings.ToJudgementRules(), logBattleEvents, new ResourcesCharacterDataSource(),
                BattleSetupFlow.IsSetupScene && BattleSetupFlow.Selection != null ? BattleSetupFlow.Selection.AllyPolicy : TeamPolicy.Flexible);
            _survivalMode?.Initialize(_battleManager, new BattleResultView(battleResultFont), rulesSettings.ToBattleRules().TicksPerSecond);
            _damageNumbers?.Initialize(_battleManager, battleResultFont);
            _rangedBolts?.Initialize(_battleManager, rulesSettings.ToBattleRules().TicksPerSecond);
            _ultimateVisuals?.Initialize(_battleManager, rulesSettings.ToBattleRules().TicksPerSecond);
            _ultimateCutIn?.Initialize(_battleManager, battleResultFont);
            if (showReasonSpeech)
                _speechBubbles?.Initialize(_battleManager, battleResultFont, rulesSettings.ToBattleRules().TicksPerSecond);
            _battleCamera?.Initialize(_battleManager, frameKnightBattle);
            _dispositionPostures?.Initialize(_battleManager);
            _policyHud?.Initialize(_battleManager, battleResultFont);
            _clock?.Initialize(_battleManager);
            _clockHud?.Initialize(_battleManager, _clock, battleResultFont);
            _teamHealthHud?.Initialize(_battleManager);
            _skillHud?.Initialize(_battleManager);
            _dangerLine?.Initialize(_battleManager, rulesSettings.ToBattleRules().TicksPerSecond);
            _hitFeelPanel?.Initialize(_battleManager, hitFeel, battleResultFont);
            _hitFeel?.Initialize(_battleManager, _damageNumbers, _ultimateVisuals, _clock,
                Resources.Load<HitFeelSoundBank>(HitFeelSoundBank.ResourcePath), rulesSettings.ToBattleRules().TicksPerSecond);
            if (showOcclusionOutlines)
                _occlusionOutlines?.Initialize(_battleManager);

            Activate();
        }

        public override void Activate()
        {
            _inputManager?.Activate();
            _cameraManager?.Activate();
            _characterManager?.Activate();
            _battleManager?.Activate();
            _survivalMode?.Activate();
            _damageNumbers?.Activate();
            _rangedBolts?.Activate();
            _ultimateVisuals?.Activate();
            _ultimateCutIn?.Activate();
            _speechBubbles?.Activate();
            _battleCamera?.Activate();
            _dispositionPostures?.Activate();
            _policyHud?.Activate();
            _clock?.Activate();
            _clockHud?.Activate();
            _teamHealthHud?.Activate();
            _skillHud?.Activate();
            _dangerLine?.Activate();
            _hitFeel?.Activate();
            _hitFeelPanel?.Activate();
            if (showOcclusionOutlines)
                _occlusionOutlines?.Activate();

            base.Activate();
        }

        public override void Deactivate()
        {
            _inputManager?.Deactivate();
            _cameraManager?.Deactivate();
            _characterManager?.Deactivate();
            _battleManager?.Deactivate();
            _survivalMode?.Deactivate();
            _damageNumbers?.Deactivate();
            _rangedBolts?.Deactivate();
            _ultimateVisuals?.Deactivate();
            _ultimateCutIn?.Deactivate();
            _speechBubbles?.Deactivate();
            _battleCamera?.Deactivate();
            _dispositionPostures?.Deactivate();
            _policyHud?.Deactivate();
            _clockHud?.Deactivate();
            _teamHealthHud?.Deactivate();
            _skillHud?.Deactivate();
            _dangerLine?.Deactivate();
            _hitFeel?.Deactivate();
            _hitFeelPanel?.Deactivate();
            _clock?.Deactivate();
            _occlusionOutlines?.Deactivate();

            base.Deactivate();
        }

        // Update is called once per frame
        void Update()
        {
            // 타격감(표현): 지난 프레임에 그림 · 카메라에 얹은 어긋남을 먼저 걷는다(다른 것이 자리를 읽기 전에).
            if (_hitFeel != null)
            {
                _hitFeel.Settings = hitFeel;
                _hitFeel.BeginFrame();
                _survivalMode.VictoryResultDelaySec = _hitFeel.VictoryResultDelaySec;
                // 맞는 순간에는 말풍선 · 다른 궁극기와 강공격의 예고가 물러난다(누가 맞았는지 보이게).
                _speechBubbles.Hush = _hitFeel.Hush;
                _ultimateVisuals.Hush = _hitFeel.Hush;
                _dangerLine.Hush = _hitFeel.Hush;
                _battleManager.Hush = _hitFeel.Hush;
            }
            _hitFeelPanel?.ChainUpdate();
            _characterManager?.ChainUpdate();
            _inputManager?.ChainUpdate();
            // 방침 단추(입력): 누르면 이 프레임의 틱부터 새 방침이다.
            _policyHud?.ChainUpdate();
            _clockHud?.ChainUpdate();
            // 입력(이동 의도)을 읽은 뒤 고정 틱을 돌리고 결과를 캐릭터 그림에 옮긴다.
            _battleManager?.ChainUpdate();
            _teamHealthHud?.ChainUpdate();
            _skillHud?.ChainUpdate();
            _dangerLine?.ChainUpdate();
            // 판 흐름(끝났으면 결과 · R 다시 하기). 다시 하면 다음 프레임부터 새 판의 틱이 돈다.
            _survivalMode?.ChainUpdate();
            // 피해 숫자(표현): 떠 있는 숫자를 올리고 흐리게 한다.
            _damageNumbers?.ChainUpdate();
            // 원거리 탄(표현): 원거리 유닛의 새 휘두르기에 탄을 띄워 맞는 순간에 닿게 한다.
            _rangedBolts?.ChainUpdate();
            _ultimateVisuals?.ChainUpdate();
            _ultimateCutIn?.ChainUpdate();
            // 까닭 말풍선(표현): 말한 기사를 따라가고 흐려진다.
            _speechBubbles?.ChainUpdate();
            // 성향 몸짓(표현): 서 있는 기사의 버릇 · 걷기 시작의 첫 동작을 그림에만 얹는다(윤곽이 가림을 재기 전에).
            if (_dispositionPostures != null)
            {
                _dispositionPostures.IsShown = showDispositionPostures;
                _dispositionPostures.ChainUpdate();
            }
            // 타격감(표현): 몸짓까지 얹은 그림에 멈칫 · 밀림을 더 얹고 번쩍임 · 파편 · 충격파를 낸다.
            _hitFeel?.ChainUpdate();
            // 가려진 기사 윤곽(표현): 캐릭터 그림을 옮긴 뒤 가림을 잰다.
            if (_occlusionOutlines != null)
            {
                _occlusionOutlines.OutlineWidthShare = occlusionOutlineWidth;
                _occlusionOutlines.ChainUpdate();
            }
            // 시간 빠르기(배속 · 일시정지 · 결정타의 느린 장면)는 이 프레임의 일이 다 끝난 뒤에 한 번 정한다.
            _clock?.ChainUpdate();
        }

        private void LateUpdate()
        {
            // 기사끼리 맞붙는 판이면 싸움 전체를 담는 카메라, 아니면 조종하는 기사를 따라가는 카메라.
            if (_battleCamera != null && _battleCamera.IsFramingBattle)
            {
                _battleCamera.MaxUnitScreenShare = knightScreenShare;
                _battleCamera.ChainLateUpdate();
            }
            else
                _cameraManager?.ChainLateUpdate();

            // 화면 흔들림은 카메라가 자리를 잡은 뒤에 얹는다.
            _hitFeel?.ChainLateUpdate();
        }

        // 장면이 바뀔 때 배속 · 느린 장면이 남지 않게.
        private void OnDestroy()
        {
            _hitFeel?.Deactivate();
            _clock?.Deactivate();
        }

        public void SetGameState(GameState gameState)
        {
            
        }
    }
}
