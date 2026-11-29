namespace Characters
{
    /// <summary>
    /// 캐릭터의 전투 편(인스펙터 값). 기본은 «캐릭터 종류대로»(플레이어 캐릭터 = 아군, 그 밖 = 적)라 이 값을 두기 전의 장면은 그대로다.
    /// 기사끼리 맞붙일 때 적 기사는 Enemy 로 둔다. 값은 저장되므로 있는 값을 바꾸지 말고 뒤에 더한다.
    /// </summary>
    public enum BattleSide
    {
        ByCharacterType = 0,
        Ally = 1,
        Enemy = 2,
    }
}
