using System.Collections.Generic;

using Battles.Simulation;

namespace Battles
{
    /// <summary>팀 방침의 보이는 이름 · 한 줄 설명(편성 화면과 전투 중 단추가 같은 글을 쓴다). 설명은 시뮬이 실제로 바꾸는 것만 적는다 ⚑.</summary>
    public static class TeamPolicyTexts
    {
        /// <summary>화면에 늘어놓는 차례(전투 중 1 · 2 · 3 키도 이 차례).</summary>
        public static readonly IReadOnlyList<TeamPolicy> DisplayOrder = new[] { TeamPolicy.Offensive, TeamPolicy.Defensive, TeamPolicy.Flexible };

        public const string EffectSeparator = "  ·  ";

        public static string NameOf(TeamPolicy policy) => policy switch
        {
            TeamPolicy.Offensive => "공격형",
            TeamPolicy.Defensive => "방어형",
            _ => "유연형",
        };

        /// <summary>마디 사이는 EffectSeparator — 좁은 칸에서는 그 자리에서 줄을 바꾼다(낱말 가운데서 끊기지 않게).</summary>
        public static string EffectOf(TeamPolicy policy) => policy switch
        {
            TeamPolicy.Offensive => "뒤쪽 적을 노려요" + EffectSeparator + "덜 물러서요",
            TeamPolicy.Defensive => "약한 아군을 지켜요" + EffectSeparator + "일찍 물러서요",
            _ => "동료와 같은 적을 쳐요",
        };
    }
}
