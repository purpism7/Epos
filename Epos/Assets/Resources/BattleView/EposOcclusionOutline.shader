// 가려진 기사 윤곽(표현 전용 ⚑ — 배운 원리 3-7 «윤곽만 비치기»). BattleOcclusionOutlines 가 쓴다.
// 한 기사를 두 번에 나눠 그린다:
//   ① 표시(색 없음): 자기 그림 자리에 스텐실 칸 하나(기사마다 다른 비트)를 켠다.
//   ② 윤곽: 같은 그림을 화면에서 몇 픽셀씩 여덟 방향으로 밀어 편 색으로 칠하되, ①에서 켠 자기 칸은 건너뛴다 → 바깥 테두리만 남는다.
// 스파인 그림은 조각(부위)마다 따로 그려지지만 ①이 조각을 다 합친 자리를 막으므로 안쪽 선은 생기지 않는다.
// 비트 칸을 쓰므로 두 기사의 그림이 겹쳐도 서로의 표시를 지우지 않는다(한 화면에 여덟 기사까지).
// Resources 아래에 두어 빌드에도 들어가고 Shader.Find 로 찾는다.
Shader "Epos/Battle/OcclusionOutline"
{
    Properties
    {
        [NoScaleOffset] _MainTex ("Atlas", 2D) = "white" {}
        _Color ("Color", Color) = (1, 1, 1, 1)
        _Offset ("Offset (x, y = screen-height fraction)", Vector) = (0, 0, 0, 0)
        _Cutoff ("Alpha Cutoff", Range(0, 1)) = 0.5
        _StencilRef ("Stencil Ref", Float) = 0
        _StencilReadMask ("Stencil Read Mask", Float) = 255
        _StencilWriteMask ("Stencil Write Mask", Float) = 255
        [Enum(UnityEngine.Rendering.CompareFunction)] _StencilComp ("Stencil Comparison", Float) = 8
        [Enum(UnityEngine.Rendering.StencilOp)] _StencilPass ("Stencil Pass", Float) = 0
        _ColorMask ("Color Mask", Float) = 15
    }

    SubShader
    {
        Tags { "Queue" = "Transparent" "IgnoreProjector" = "True" "RenderType" = "Transparent" "PreviewType" = "Plane" }
        Cull Off
        ZWrite Off
        ZTest Always
        Blend SrcAlpha OneMinusSrcAlpha
        ColorMask [_ColorMask]

        Stencil
        {
            Ref [_StencilRef]
            ReadMask [_StencilReadMask]
            WriteMask [_StencilWriteMask]
            Comp [_StencilComp]
            Pass [_StencilPass]
        }

        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"

            sampler2D _MainTex;
            fixed4 _Color;
            float4 _Offset;
            fixed _Cutoff;

            struct appdata
            {
                float4 vertex : POSITION;
                float2 uv : TEXCOORD0;
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                float2 uv : TEXCOORD0;
            };

            v2f vert (appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                // 화면 세로에 대한 몫 → 픽셀 → 클립 공간(가로 · 세로가 같은 픽셀 굵기가 되게).
                float2 pixels = _Offset.xy * _ScreenParams.y;
                o.pos.xy += pixels * 2.0 / _ScreenParams.xy * o.pos.w;
                o.uv = v.uv;
                return o;
            }

            fixed4 frag (v2f i) : SV_Target
            {
                clip(tex2D(_MainTex, i.uv).a - _Cutoff);
                return _Color;
            }
            ENDCG
        }
    }
}
