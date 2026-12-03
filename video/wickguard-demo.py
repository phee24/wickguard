# WickGuard demo video — Manim (Day 6).
# Renders a <3 min demo: problem -> architecture -> live wick (Day-3-LIVE)
# -> live crash (Day-3-LIVE) -> AI agent (fork-verified, honestly labelled)
# -> on-chain evidence. STUB mode is labelled wherever the agent appears:
# there is no Claude API key, so no frame ever claims an LLM decided.
# All tx hashes / scores / addresses below are the real Day-3-LIVE values.
#
# Render:  ~/workspace/animation-toolkit/manim/venv/bin/python -m manim render \
#            -qm --format=mp4 video/wickguard-demo.py WickGuardDemo
# (use -qh for the 1080p final). Output lands in media/videos/...
from manim import *


class WickGuardDemo(Scene):
    def caption(self, line1, line2=None):
        t = Text(line1, font_size=26, color=WHITE).to_edge(DOWN, buff=0.35)
        if line2:
            t2 = Text(line2, font_size=22, color=GREY_B).next_to(t, DOWN, buff=0.08)
            return VGroup(t, t2)
        return t

    def construct(self):
        # ---------- 1. Title ----------
        title = Text("WickGuard", font_size=84, color=BLUE_B)
        sub = Text("AI-Gated Stop-Loss Sentinel", font_size=36, color=WHITE)
        sub.next_to(title, DOWN, buff=0.3)
        track = Text("Reactive Meets AI  •  Reactive Omni Buildathon",
                     font_size=26, color=GREY_B)
        track.next_to(sub, DOWN, buff=0.4)
        stub = Text("Live on Lasna + Base Sepolia testnets  •  Agent demo in STUB mode",
                    font_size=22, color=YELLOW)
        stub.next_to(track, DOWN, buff=0.3)
        self.play(Write(title), run_time=2)
        self.play(Write(sub), Write(track), run_time=2)
        self.play(Write(stub), run_time=1.5)
        self.wait(2.5)
        self.play(FadeOut(title), FadeOut(sub), FadeOut(track), FadeOut(stub))

        # ---------- 2. Problem ----------
        h = Text("The problem: naive stop-loss sells into wicks",
                 font_size=32, color=WHITE).to_edge(UP, buff=0.6)
        b1 = Text("Price drops 25% for seconds, then recovers.", font_size=26)
        b1.next_to(h, DOWN, buff=0.5)
        b2 = Text("A fixed threshold sells at the very bottom.",
                  font_size=26).next_to(b1, DOWN, buff=0.25)
        b3 = Text("WickGuard scores every move with an on-chain neural",
                  font_size=26, color=BLUE_B).next_to(b2, DOWN, buff=0.5)
        b4 = Text("network — and an AI agent decides the grey cases.",
                  font_size=26, color=BLUE_B).next_to(b3, DOWN, buff=0.25)
        self.play(Write(h), run_time=1.5)
        self.play(Write(b1), Write(b2), run_time=2.5)
        self.play(Write(b3), Write(b4), run_time=2.5)
        self.wait(3)
        self.play(FadeOut(h), FadeOut(b1), FadeOut(b2), FadeOut(b3),
                  FadeOut(b4))

        # ---------- 3. Architecture ----------
        h = Text("How it works — event-driven, no polling",
                 font_size=32).to_edge(UP, buff=0.6)
        feed = Rectangle(width=3.4, height=1.0, color=BLUE_B)
        feed.move_to(LEFT * 4.2 + UP * 1.2)
        feed_t = Text("PriceFeed\nBase Sepolia", font_size=22).move_to(feed)
        v3 = Rectangle(width=3.4, height=1.4, color=GREEN)
        v3.move_to(ORIGIN + UP * 1.2)
        v3_t = Text("WickGuard V3\nNN on-chain\nLasna", font_size=22).move_to(v3)
        agent = Rectangle(width=3.4, height=1.0, color=YELLOW)
        agent.move_to(RIGHT * 4.2 + UP * 1.2)
        agent_t = Text("AI agent\noff-chain", font_size=22).move_to(agent)
        vault = Rectangle(width=3.4, height=1.0, color=BLUE_B)
        vault.move_to(ORIGIN + DOWN * 1.6)
        vault_t = Text("GuardedVault\nBase Sepolia", font_size=22).move_to(vault)
        a1 = Arrow(feed.get_right(), v3.get_left(), buff=0.1, color=WHITE)
        a2 = Arrow(v3.get_right(), agent.get_left(), buff=0.1, color=YELLOW)
        a3 = Arrow(agent.get_bottom(), vault.get_right(), buff=0.1, color=YELLOW)
        a4 = Arrow(v3.get_bottom(), vault.get_top(), buff=0.1, color=GREEN)
        cap = self.caption("HARD score (>=850): callback straight away.",
                           "REVIEW (550-849): the agent decides.")
        self.play(Write(h), run_time=1.5)
        self.play(Create(feed), Write(feed_t), run_time=1.2)
        self.play(Create(v3), Write(v3_t), run_time=1.2)
        self.play(GrowArrow(a1), run_time=0.8)
        self.play(Create(agent), Write(agent_t), run_time=1.2)
        self.play(GrowArrow(a2), run_time=0.8)
        self.play(Create(vault), Write(vault_t), run_time=1.2)
        self.play(GrowArrow(a3), GrowArrow(a4), run_time=1)
        self.play(Write(cap), run_time=1.5)
        self.wait(3)
        self.play(FadeOut(h), FadeOut(feed), FadeOut(feed_t), FadeOut(v3),
                  FadeOut(v3_t), FadeOut(agent), FadeOut(agent_t),
                  FadeOut(vault), FadeOut(vault_t), FadeOut(a1), FadeOut(a2),
                  FadeOut(a3), FadeOut(a4), FadeOut(cap))

        # ---------- 4. Live wick ----------
        h = Text("Live test 1 — wick: $100 -> $75 -> $100",
                 font_size=32).to_edge(UP, buff=0.5)
        axes = Axes(x_range=[0, 2, 1], y_range=[50, 110, 10],
                    x_length=8.5, y_length=3.6,
                    axis_config={"color": GREY_B}).shift(DOWN * 0.3)
        axes.y_axis.set_tick_labels([Text(str(v), font_size=18)
                                     for v in (50, 60, 70, 80, 90, 100, 110)])
        p0, p1, p2 = axes.c2p(0, 100), axes.c2p(1, 75), axes.c2p(2, 100)
        line = VMobject(color=BLUE_B, stroke_width=5)
        line.set_points_as_corners([p0, p1, p2])
        dot = Dot(color=YELLOW).move_to(p0)
        score = Text("NN score: 89  (ignore)", font_size=28,
                     color=GREY_B).to_edge(UP, buff=1.35)
        cap = self.caption("Wick -25%: score 812 — REVIEW, DecisionRequested.",
                           "React tx 0xfb2b35af…88f87  •  Lasna block 9227475")
        self.play(Write(h), Create(axes), run_time=1.5)
        self.play(Write(score), run_time=1)
        self.play(Create(line), MoveAlongPath(dot, line), run_time=7)
        score2 = Text("NN score: 812  (REVIEW)", font_size=28, color=YELLOW)
        score2.move_to(score)
        self.play(Transform(score, score2), run_time=1)
        self.play(Write(cap), run_time=1.5)
        self.wait(2)
        score3 = Text("NN score: 70  (ignore) — position survived",
                      font_size=28, color=GREEN)
        score3.move_to(score)
        self.play(Transform(score, score3), run_time=1)
        self.wait(2.5)
        self.play(FadeOut(h), FadeOut(axes), FadeOut(line), FadeOut(dot),
                  FadeOut(score), FadeOut(cap))

        # ---------- 5. Live crash ----------
        h = Text("Live test 2 — crash: $100 -> $60",
                 font_size=32).to_edge(UP, buff=0.5)
        axes = Axes(x_range=[0, 1, 1], y_range=[50, 110, 10],
                    x_length=8.5, y_length=3.6,
                    axis_config={"color": GREY_B}).shift(DOWN * 0.3)
        axes.y_axis.set_tick_labels([Text(str(v), font_size=18)
                                     for v in (50, 60, 70, 80, 90, 100, 110)])
        q0, q1 = axes.c2p(0, 100), axes.c2p(1, 60)
        line = VMobject(color=RED, stroke_width=5)
        line.set_points_as_corners([q0, q1])
        dot = Dot(color=YELLOW).move_to(q0)
        score = Text("NN score: 955  (HARD)", font_size=28,
                     color=RED).to_edge(UP, buff=1.35)
        cap = self.caption("Crash -40%: 2 stop-loss callbacks, wallet +12,000 mUSD.",
                           "React 0x2f53a77f…6763f  •  Callbacks 0x1b5e1008… / 0x9c1fe753…")
        self.play(Write(h), Create(axes), run_time=1.5)
        self.play(Create(line), MoveAlongPath(dot, line), run_time=5)
        self.play(Write(score), run_time=1)
        self.play(Write(cap), run_time=1.5)
        self.wait(3.5)
        self.play(FadeOut(h), FadeOut(axes), FadeOut(line), FadeOut(dot),
                  FadeOut(score), FadeOut(cap))

        # ---------- 6. Agent (fork-verified, labelled) ----------
        h = Text("The AI agent — deciding the grey cases",
                 font_size=32).to_edge(UP, buff=0.6)
        s1 = Text("1. Listens for DecisionRequested on Lasna.", font_size=26)
        s1.next_to(h, DOWN, buff=0.5)
        s2 = Text("2. Observes the price for 60 seconds.", font_size=26)
        s2.next_to(s1, DOWN, buff=0.25)
        s3 = Text("3. HOLD (dismiss) if it recovered — EXECUTE if it kept falling.",
                  font_size=26).next_to(s2, DOWN, buff=0.25)
        s4 = Text("Verified end-to-end in a local fork: 17/17 checks.",
                  font_size=26, color=GREEN).next_to(s3, DOWN, buff=0.5)
        s5 = Text("HOLD -> dismiss 0x12bbec26…   EXECUTE -> confirm 0x784faeb3…",
                  font_size=22, color=GREY_B).next_to(s4, DOWN, buff=0.25)
        s6 = Text("STUB mode in this demo: deterministic policy, not an LLM call.",
                  font_size=24, color=YELLOW).next_to(s5, DOWN, buff=0.5)
        s7 = Text("Live agent decision still pending — funds shortfall ~0.025 lREACT.",
                  font_size=22, color=GREY_B).next_to(s6, DOWN, buff=0.25)
        self.play(Write(h), run_time=1.5)
        self.play(Write(s1), Write(s2), Write(s3), run_time=3)
        self.play(Write(s4), Write(s5), run_time=2.5)
        self.play(Write(s6), Write(s7), run_time=2)
        self.wait(3)
        self.play(FadeOut(h), FadeOut(s1), FadeOut(s2), FadeOut(s3),
                  FadeOut(s4), FadeOut(s5), FadeOut(s6), FadeOut(s7))

        # ---------- 7. Evidence ----------
        h = Text("On-chain evidence — all verified",
                 font_size=32).to_edge(UP, buff=0.6)
        e1 = Text("V3 (Lasna):  0x3810F6b1…7904   — Sourcify exact match",
                  font_size=24).next_to(h, DOWN, buff=0.5)
        e2 = Text("Vault (Base):  0x3EF0Ac59…c079   — Sourcify exact match",
                  font_size=24).next_to(e1, DOWN, buff=0.25)
        e3 = Text("PriceFeed (Base):  0xd82e6c6b…Fd3   — Sourcify exact match",
                  font_size=24).next_to(e2, DOWN, buff=0.25)
        e4 = Text("Full loop, wick:  0x99c33713…  ->  0xfb2b35af…  (review)",
                  font_size=24).next_to(e3, DOWN, buff=0.5)
        e5 = Text("Full loop, crash:  0x27c43df3…  ->  0x2f53a77f…  ->  2 callbacks",
                  font_size=24).next_to(e4, DOWN, buff=0.25)
        e6 = Text("V3 state: 6 reacts  •  2 stop-losses  •  1 review  •  debt 0",
                  font_size=24, color=GREEN).next_to(e5, DOWN, buff=0.5)
        self.play(Write(h), run_time=1.5)
        self.play(Write(e1), Write(e2), Write(e3), run_time=2.5)
        self.play(Write(e4), Write(e5), Write(e6), run_time=2.5)
        self.wait(2.5)
        self.play(FadeOut(h), FadeOut(e1), FadeOut(e2), FadeOut(e3),
                  FadeOut(e4), FadeOut(e5), FadeOut(e6))

        # ---------- 8. Outro ----------
        t = Text("WickGuard", font_size=60, color=BLUE_B)
        o1 = Text("Built during the event  •  Testnet only  •  Open source",
                  font_size=26).next_to(t, DOWN, buff=0.4)
        o2 = Text("Track: Reactive Meets AI", font_size=26, color=GREY_B)
        o2.next_to(o1, DOWN, buff=0.3)
        self.play(Write(t), run_time=1.5)
        self.play(Write(o1), Write(o2), run_time=1.5)
        self.wait(2)
