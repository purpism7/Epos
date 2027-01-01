using UnityEngine;
using System;

using Spine.Unity;

using Actor;
using Battles.Simulation;
using Characters.Actions;
using Characters.Data;
using Commons;

namespace Characters
{
    public abstract class Character : MonoEntity, IActor
    {
        public Transform Transform => _cachedTransform;
        
        public SkeletonAnimation SkeletonAnimation => skeletonAnimation;
        public IActionController ActionController => actionController;
        public CharacterAnimator CharacterAnimator => _characterAnimator;
        public BattleStatsSettings BattleStats => battleStats;

        /// <summary>캐릭터 데이터 id(기사 또는 종류). 비었으면 Battle Stats 만 쓴다.</summary>
        public string DataId => dataId;

        /// <summary>편성 화면이 장면에 새로 세운 기사의 데이터 id 를 정한다. 전투가 캐릭터를 모으기 전(장면을 읽은 직후)에만 부른다.</summary>
        public void SetDataId(string id) => dataId = id ?? string.Empty;

        /// <summary>전투 편. 인스펙터의 Battle Side 가 «캐릭터 종류대로»면 DefaultBattleTeam(플레이어 캐릭터 = 아군, 그 밖 = 적).</summary>
        public BattleTeam BattleTeam => battleSide switch
        {
            BattleSide.Ally => BattleTeam.Ally,
            BattleSide.Enemy => BattleTeam.Enemy,
            _ => DefaultBattleTeam,
        };

        /// <summary>Battle Side 가 «캐릭터 종류대로»일 때의 편. 기본은 적이고 PlayerCharacter 가 아군으로 바꾼다.</summary>
        protected virtual BattleTeam DefaultBattleTeam => BattleTeam.Enemy;

        protected SkeletonAnimation skeletonAnimation = null;
        protected ActionController actionController = null;
        
        [Tooltip("캐릭터 데이터 id(Tools/Epos/캐릭터 데이터 창의 기사 id 또는 종류 id). 있으면 데이터의 값이 아래 Battle Stats 보다 앞서고, 데이터에서 빈 칸만 Battle Stats 값을 쓴다. 비우면 Battle Stats 만 쓴다.")]
        [CharacterDataId] [SerializeField] private string dataId = "";

        [Tooltip("스파인 원본 그림이 뒤집지 않은 상태(ScaleX = +1)에서 바라보는 좌우 방향. 좌우 반전은 이 값으로 정하므로 SkeletonRenderer 의 Initial Flip X 는 끈 채로 둔다.")]
        [SerializeField] private HorizontalFacing artFacing = HorizontalFacing.Right;

        [Tooltip("전투 능력치 ⚑(임시값). 판을 시작할 때(플레이 시작 · R 다시 하기) 읽어 전투 시뮬에 넘긴다(판 도중에 바꾸면 다음 판부터). 공격 피해 0 = 공격하지 않는 허수아비, 이동 속도 0 = 제자리. Data Id 가 있으면 데이터에서 빈 칸만 이 값을 쓴다.")]
        [SerializeField] private BattleStatsSettings battleStats = new BattleStatsSettings();

        [Tooltip("전투 편. «By Character Type» = 플레이어 캐릭터는 아군, 그 밖(몬스터)은 적. 기사끼리 맞붙일 때 적 기사는 Enemy 로 둔다. 플레이를 시작할 때 한 번 읽는다(R 다시 하기는 같은 편 그대로).")]
        [SerializeField] private BattleSide battleSide = BattleSide.ByCharacterType;

        private CharacterAnimator _characterAnimator = null;
        private MeshRenderer _meshRenderer = null;
        
        public override void Initialize()
        {
            base.Initialize();
            
            skeletonAnimation = GetComponentInChildren<SkeletonAnimation>();
            _characterAnimator = new CharacterAnimator(skeletonAnimation, artFacing);

            actionController = new ActionController(this);
        }

        public override void Activate()
        {
            actionController?.Activate();

            base.Activate();
        }

        public override void Deactivate()
        {
            actionController?.Deactivate();

            base.Deactivate();
        }

        public override void ChainUpdate()
        {
            base.ChainUpdate();
            
            actionController?.ChainUpdate();
        }
        
        /// <summary>그림(스파인 메시)의 지금 위 끝 높이(월드 y) — 머리 위에 무언가를 띄울 때(표현 전용). 그림이 아직 그려지지 않았으면 false.</summary>
        public bool TryGetVisualTop(out float topY)
        {
            topY = 0f;

            if (_meshRenderer == null && SkeletonAnimation != null)
                _meshRenderer = SkeletonAnimation.GetComponent<MeshRenderer>();

            if (_meshRenderer == null)
                return false;

            var bounds = _meshRenderer.bounds;
            if (!(bounds.size.y > 0.0001f))
                return false;

            topY = bounds.max.y;
            return true;
        }

        /// <summary>지금 그림의 그리기 순서(SetSortingOrder 가 정한 값 — 앞에 설수록 크다). 아직 그림이 없으면 0.</summary>
        public int SortingOrder => _meshRenderer != null ? _meshRenderer.sortingOrder : 0;

        public void SetSortingOrder(float order)
        {
            var sortingOrder = Mathf.CeilToInt(-order * 100f);

            if (_meshRenderer == null)
            {
                if (SkeletonAnimation == null)
                    return;
                
                _meshRenderer = SkeletonAnimation.GetComponent<MeshRenderer>();

                if (_meshRenderer == null)
                    return;
            }

            // MeshRenderer가 비활성화되어 있으면 활성화
            if (!_meshRenderer.enabled)
                _meshRenderer.enabled = true;
            
            // MeshRenderer의 gameObject가 비활성화되어 있으면 활성화
            if (!_meshRenderer.gameObject.activeInHierarchy)
                _meshRenderer.gameObject.SetActive(true);
            
            _meshRenderer.sortingOrder = sortingOrder;
        }
    }
}

