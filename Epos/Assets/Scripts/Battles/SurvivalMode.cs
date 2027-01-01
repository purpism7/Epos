using System.Collections.Generic;
using UnityEngine;
using UnityEngine.InputSystem;

using Battles.Result;
using Battles.Setup;
using Battles.Simulation;
using Managers;

namespace Battles
{
    /// <summary>
    /// 서바이벌 장면의 판 흐름: 시작하면 바로 싸운다 → 한쪽이 모두 전투 불능이면 결과를 띄운다 → «다시 하기»(단추 · R 키)로 같은 배치에서 다시.
    /// 승패를 가르는 규칙은 시뮬 쪽(BattleOutcomeJudge)에 있고, 여기는 결과 화면과 다시 하기 입력만 잇는다.
    /// 판의 이벤트를 세어(BattleResultTally) 결과 창에 «MVP · 연계 n회 · 이긴 이유 3줄»을 함께 띄운다(확정 원리 3절 — 표현 전용).
    /// 편성 화면이 있는 장면이면 «편성 바꾸기»(단추 · F 키)로 편성 화면에 돌아간다(BattleSetupFlow — 고른 것은 그대로).
    /// </summary>
    public sealed class SurvivalMode : BattleMode
    {
        private IBattleManager _battleManager = null;
        private BattleResultView _resultView = null;
        private BattleResultTally _tally = null;
        private readonly List<ResultUnit> _resultUnits = new List<ResultUnit>(8);
        private float _resultDelayLeft = 0f;
        // 단추를 누른 것은 적어 두었다가 키와 같은 자리(ChainUpdate)에서 받는다 — 프레임 중간에 판이 바뀌지 않게.
        private bool _isRestartRequested = false;
        private bool _isSetupRequested = false;

        /// <summary>이긴 판의 결과 창을 이만큼(실제 시간 초) 늦게 띄운다(결정타의 느린 장면을 가리지 않게). 0 이면 바로.</summary>
        public float VictoryResultDelaySec { get; set; } = 0f;

        public void Initialize(IBattleManager battleManager, BattleResultView resultView, int ticksPerSecond)
        {
            _battleManager = battleManager;
            _resultView = resultView;
            _tally = new BattleResultTally(ticksPerSecond);

            _resultView?.AddButton("R", "다시 하기", () => _isRestartRequested = true);
            if (BattleSetupFlow.IsSetupScene)
                _resultView?.AddButton("F", "편성 바꾸기", () => _isSetupRequested = true);
        }

        public override void Activate()
        {
            if (_battleManager == null)
                return;

            _battleManager.OnBattleEnded -= OnBattleEnded;
            _battleManager.OnBattleEnded += OnBattleEnded;
            _battleManager.OnBattleEvent -= OnBattleEvent;
            _battleManager.OnBattleEvent += OnBattleEvent;

            // 켜기 전에 이미 끝난 판이면 결과를 바로 띄운다.
            if (_battleManager.Outcome != BattleOutcome.Ongoing)
                ShowResult(_battleManager.Outcome);

            base.Activate();
        }

        public override void Deactivate()
        {
            if (_battleManager != null)
            {
                _battleManager.OnBattleEnded -= OnBattleEnded;
                _battleManager.OnBattleEvent -= OnBattleEvent;
            }

            base.Deactivate();
        }

        public override void ChainUpdate()
        {
            base.ChainUpdate();

            // 다시 하기는 판이 끝난 뒤에만 받는다.
            if (!IsActive || _battleManager == null || _battleManager.Outcome == BattleOutcome.Ongoing)
                return;

            // 결과 창이 뜰 때까지는 다시 하기 · 편성 바꾸기도 받지 않는다.
            if (_resultDelayLeft > 0f)
            {
                _resultDelayLeft -= Time.unscaledDeltaTime;
                if (_resultDelayLeft > 0f)
                    return;

                ShowResult(_battleManager.Outcome);
            }

            bool isSetupChosen = _isSetupRequested || WasSetupPressed();
            bool isRestartChosen = _isRestartRequested || WasRestartPressed();
            _isSetupRequested = false;
            _isRestartRequested = false;

            if (BattleSetupFlow.IsSetupScene && isSetupChosen)
            {
                BattleSetupFlow.OpenSetup();
                return;
            }

            if (!isRestartChosen)
                return;

            _resultView?.Hide();
            _tally?.Reset();
            _battleManager.Restart();
        }

        private void OnBattleEnded(BattleOutcome outcome)
        {
            _resultDelayLeft = outcome == BattleOutcome.Victory ? VictoryResultDelaySec : 0f;
            if (_resultDelayLeft <= 0f)
                ShowResult(outcome);
        }

        // 판이 끝난 뒤의 이벤트(남은 쪽이 서서 기다리는 동안)는 세지 않는다.
        private void OnBattleEvent(BattleEvent battleEvent)
        {
            if (_tally != null && _battleManager.Outcome == BattleOutcome.Ongoing)
                _tally.Record(battleEvent);
        }

        private void ShowResult(BattleOutcome outcome)
        {
            if (_resultView == null)
                return;

            if (_tally == null)
            {
                _resultView.Show(outcome);
                return;
            }

            _resultUnits.Clear();
            for (int unitId = 0; _battleManager.TryGetUnit(unitId, out var unit); unitId++)
            {
                _battleManager.TryGetUnitName(unitId, out string name);
                _resultUnits.Add(new ResultUnit(unitId, unit.Team, name, BattleResultTally.DispositionTag(unit.Disposition), unit.HasUltimate));
            }

            var summary = _tally.Summarize(outcome, _resultUnits, GetComboName);
            _resultView.Show(outcome, summary);
        }

        private string GetComboName(int casterId, int responderId)
        {
            return _battleManager.TryGetComboName(casterId, responderId, out string name) ? name : null;
        }

        private static bool WasSetupPressed()
        {
            var keyboard = Keyboard.current;
            return keyboard != null && keyboard.fKey.wasPressedThisFrame;
        }

        private static bool WasRestartPressed()
        {
            var keyboard = Keyboard.current;
            return keyboard != null && keyboard.rKey.wasPressedThisFrame;
        }
    }
}
