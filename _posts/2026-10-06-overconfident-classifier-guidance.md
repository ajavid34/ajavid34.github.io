---
title: "An Overconfident Classifier Is a Poor Guide"
tags: [Diffusion Models, Research]
math: true
---

Classifier guidance [[1]](#ref-1) is one of the simplest ways to make a diffusion model generate what you ask for. Take a trained diffusion model and a classifier, and at every denoising step nudge the sample in the direction that makes the classifier more convinced it is looking at, say, a golden retriever.

The catch: the classifier tends to make up its mind long before the image is finished. And once it is certain, it has nothing left to say.

Our ISIT 2026 paper, [*Enhanced Classifier-Guided Diffusion through Information-Theoretic Regularization*](https://doi.org/10.1109/ISIT62367.2026.11654014), fixes this at sampling time. The short version:

- **Problem.** The classifier becomes overconfident too early, the guidance score nearly vanishes, and sampling loses its class-contrast information.
- **Idea.** Add a class-aware, information-theoretic regularizer to the guidance score that keeps the contrast directions alive, without retraining either model.
- **Theory.** Closed-form guidance gradients for a whole family of $$f$$-divergences, and a guarantee, exact for reverse KL, that class-contrast terms survive when the classifier saturates.
- **Result.** On ImageNet 128×128, the Jensen-Shannon version gives the best trade-off: FID **2.13**, with competitive precision and improved recall.

## What the guidance score needs to do

Let $$f_i(x)$$ be the classifier's logit for class $$i$$, and $$p(i \mid x)$$ the softmax over the $$N$$ classes. Guidance toward a target class $$y$$ follows the classifier score

$$
\nabla_x \log p(y \mid x) = \nabla_x f_y(x) - \sum_{i=1}^{N} p(i \mid x)\, \nabla_x f_i(x).
$$

The first term points toward the target class. The second is an average over all classes, weighted by what the classifier currently believes. The score is useful because it *contrasts* the target direction with the competing ones. We will need the same object for every class, so write $$g_i(x) = \nabla_x f_i(x) - \sum_j p(j \mid x)\, \nabla_x f_j(x)$$ for the contrast vector of class $$i$$; the classifier score is $$g_y(x)$$.

## Failure mode: overconfidence kills the contrast

If the classifier becomes one-hot too early, $$p(y \mid x) \to 1$$, the average is $$\nabla_x f_y(x)$$ itself, the two terms cancel, and the gradient goes to zero. The sampler is still nominally classifier-guided, but its update gradually behaves like the unconditional one.

This is what happens in practice. Standard classifiers assign high confidence even to partially generated images, and the most confident quarter of samples sits at near-perfect confidence for much of the trajectory:

![Target-class probability against diffusion timestep for the average sample and the top 25% most confident samples, with three stages of a sample shown below](/images/posts/overconfident-classifier-guidance/overconfidence.png){: .figure-narrow}

*Target-class probability under standard classifier guidance; sampling runs from right to left. Below: what a sample looks like late, midway and early in denoising.*

## What existing fixes leave open

| Method | Fixed at | Frozen models | In our setting |
|:-------|:---------|:--------------|:---------------|
| Classifier guidance [[1]](#ref-1) | sampling | no | overconfidence can collapse the score |
| Entropy-driven training [[2]](#ref-2) | training | no | requires classifier retraining |
| Classifier-free guidance [[3]](#ref-3) | training | no | requires conditional/unconditional diffusion training |
| Temperature-scaled guidance [[4]](#ref-4) | sampling | yes | stabilizes guidance, but contrast can still degenerate |
| **This work** | sampling | yes | adds class-aware, non-vanishing contrast |

Our setting is post-hoc guidance: the diffusion model and the classifier are already trained and stay frozen. The baseline we build on, temperature-scaled guidance [[4]](#ref-4), puts separate temperatures on the target-logit term and the normalization term of the score:

$$
\nabla_x \log p_{\tau_1,\tau_2}(y \mid x) = \tau_1 \nabla_x f_y(x) - \tau_2 \sum_{i=1}^{N} p_{\tau_2}(i \mid x)\, \nabla_x f_i(x),
$$

where $$p_{\tau_2}(i \mid x)$$ is the softmax of the logits scaled by $$\tau_2$$. This makes guided denoising more stable, but it does not restore the contrast.

**Guidance degeneracy under overconfidence.** In the overconfidence regime where the tempered posterior saturates, $$p_{\tau_2}(y \mid x) \to 1$$ and $$p_{\tau_2}(i \mid x) \to 0$$ for all $$i \neq y$$,

$$
\nabla_x \log p_{\tau_1,\tau_2}(y \mid x) \;\longrightarrow\; (\tau_1 - \tau_2)\, \nabla_x f_y(x).
$$

So the guidance either vanishes ($$\tau_1 = \tau_2$$) or collapses to a single-direction signal ($$\tau_1 \neq \tau_2$$). Either way the competing-class term, and with it the class-contrast information, is gone.

## First attempt: entropy regularization

The natural fix is to keep the posterior uncertain by adding its entropy $$H(p(\cdot \mid x)) = -\sum_i p(i \mid x) \log p(i \mid x)$$ to the score, with an adaptive weight $$\lambda(t) \ge 0$$:

$$
S_{\text{entropy}}(x, y) = \log p_{\tau_1,\tau_2}(y \mid x) + \lambda(t)\, H(p(\cdot \mid x)).
$$

**Proposition 1 (Entropy-regularized gradient).** The gradient of the entropy-regularized score is

$$
\begin{aligned}
\nabla_x S_{\text{entropy}}(x, y) ={}& \tau_1 \nabla_x f_y(x) - \tau_2 \sum_{i=1}^{N} p_{\tau_2}(i \mid x)\, \nabla_x f_i(x) \\
&- \lambda(t) \sum_{i=1}^{N} p(i \mid x)\, [\log p(i \mid x) + 1]\; g_i(x).
\end{aligned}
$$

The extra term drives the classifier's distribution away from deterministic solutions, which discourages early one-hot saturation and improves diversity and recall. But it sums contrast vectors over all classes, each weighted through its own probability alone, whether or not the class has anything to do with $$y$$. The regularizer is class-agnostic: it can push the sample toward higher uncertainty at the expense of target-class fidelity. We need diversity without forgetting which class we asked for.

## Main idea: match a smoothed target distribution

We give the classifier a class-aware target: a uniform floor over all classes, plus extra mass on the target,

$$
q_y(i) = \frac{1-\epsilon}{N} + \epsilon\, \mathbb{I}_{i=y}, \qquad \epsilon \in (0,1),
$$

and penalize an $$f$$-divergence $$D_f(q \,\Vert\, p) = \sum_i q(i)\, f\big(p(i)/q(i)\big)$$ between this target and the classifier's output:

$$
S_D(x, y) = \log p_{\tau_1,\tau_2}(y \mid x) - \alpha\, D_f\big(q_y \,\Vert\, p(\cdot \mid x)\big), \qquad \alpha > 0.
$$

**Proposition 2 (Unified $$f$$-divergence gradient).** Assume the generator $$f$$ is differentiable on $$(0, \infty)$$ with $$f(1) = 0$$, and $$q_y(i) > 0$$ for all $$i$$ (Assumption 1). Then

$$
\begin{aligned}
\nabla_x S_D(x, y) ={}& \tau_1 \nabla_x f_y(x) - \tau_2 \sum_{i=1}^{N} p_{\tau_2}(i \mid x)\, \nabla_x f_i(x) \\
&- \alpha \sum_{i=1}^{N} w_f\big(q_y(i),\, p(i \mid x)\big)\, g_i(x), \qquad w_f(q, p) = p\, f'(p/q).
\end{aligned}
$$

One formula covers every divergence. The choice of $$f$$ only changes the scalar weights $$w_f$$; the geometry is always a weighted sum of class-contrast directions, and the update is in closed form.

**Corollaries 1–3 (Reverse KL, forward KL, Jensen-Shannon).** The three divergences we study give:

- Reverse KL, $$f(t) = -\log t$$: $$w_f = -q$$. Mode-covering, recall-leaning.
- Forward KL, $$f(t) = t \log t$$: $$w_f = p\,[\log(p/q) + 1]$$. Mode-seeking, precision-leaning.
- Jensen-Shannon (JS): $$w_f = p \log \frac{2p}{q+p}$$. A bounded, adaptive correction through the mixture of $$q_y$$ and $$p$$.

## Why the signal survives saturation

**Lemma 1 (Reverse KL decomposition).** The negative gradient of the reverse KL regularizer decomposes as

$$
-\nabla_x D_{\mathrm{KL}}\big(q_y \,\Vert\, p(\cdot \mid x)\big) = \underbrace{\sum_{i=1}^{N} q_y(i)\, \nabla_x f_i(x)}_{\text{target direction}} - \underbrace{\sum_{j=1}^{N} p(j \mid x)\, \nabla_x f_j(x)}_{\text{current direction}}.
$$

The regularizer pulls the sample toward the target distribution and pushes it away from the classifier's current prediction. When $$p(\cdot \mid x)$$ goes one-hot, the target-direction sum is still there, so the gradient does not vanish.

**Lemma 2 (Non-vanishing class contrast).** Let $$q_0 = (1-\epsilon)/N$$ be the floor of $$q_y$$, and assume the weight satisfies the non-degeneracy condition

$$
\liminf_{p \to 0^+} \big\lvert w_f(q_0, p) \big\rvert \;\ge\; \beta(q_0) > 0.
$$

Then for any sequence $$\{x_n\}$$ with $$p(y \mid x_n) \to 1$$, and for every non-target class $$i \neq y$$,

$$
\liminf_{n \to \infty} \big\lVert w_f\big(q_0,\, p(i \mid x_n)\big)\, g_i(x_n) \big\rVert \;\ge\; \beta(q_0)\, \liminf_{n \to \infty} \big\lVert g_i(x_n) \big\rVert.
$$

In particular, if $$\liminf_n \lVert g_i(x_n) \rVert > 0$$ for at least one $$i \neq y$$, the divergence gradient contains a non-vanishing class-contrast component in the overconfidence regime.

This is the key guarantee. Reverse KL satisfies the condition exactly: $$\lvert w_f(q_0, p) \rvert = q_0$$ for every $$p$$, so $$\beta(q_0) = q_0$$. The floor in $$q_y$$, needed anyway to keep the divergence finite, is what keeps these terms alive. Combined with the degeneracy result above, this means that for matched temperatures the classifier term vanishes but the full guidance does not generally collapse to zero, and for unmatched temperatures the divergence term adds directions beyond $$\nabla_x f_y(x)$$. Forward KL's weight, by contrast, vanishes as $$p \to 0$$, so classes with very small probability contribute negligibly to its gradient.

**Proposition 3 and Remark 1 (Gaussian mixture analysis).** To see the geometry, take data from a Gaussian mixture with $$K$$ components (the classes), weights $$b_k > 0$$, means $$\mu_k$$, covariances $$\Sigma_k$$ and posterior $$w_k(x) = p(k \mid x)$$. Proposition 3 gives the reverse-KL guidance in closed form: component $$k$$ contributes its direction $$\Sigma_k^{-1}(\mu_k - x)$$, scaled by its density and by the weight $$\Gamma_k = \tau_1 \mathbb{I}_{k=y} - \tau_2\, p_{\tau_2}(k \mid x) + \alpha\big(q_y(k) - w_k(x)\big)$$, where $$p_{\tau_2}(k \mid x)$$ is the tempered posterior over components. When all covariances are $$\Sigma_k = \sigma^2 I$$ (Remark 1), the guidance is proportional to

$$
\begin{aligned}
\frac{1}{\sigma^2}\Big[\, &\underbrace{\Big(\tau_1 + \alpha\epsilon + \alpha\tfrac{1-\epsilon}{K}\Big)(\mu_y - x)}_{\text{enhanced target direction}} \;+\; \alpha\tfrac{1-\epsilon}{K} \underbrace{\sum_{k \neq y} (\mu_k - x)}_{\text{diversity directions}} \\
&- \underbrace{\sum_{k=1}^{K} \big(\tau_2\, p_{\tau_2}(k \mid x) + \alpha\, w_k(x)\big)(\mu_k - x)}_{\text{current distribution pull}} \,\Big].
\end{aligned}
$$

Three forces: a stronger pull toward the target mean, pulls toward the other class means that keep diversity alive, and a term that subtracts the pull of the classifier's current belief. The regularizer does not merely increase confidence in the target class; it reshapes the guidance field.

Proofs are in the paper and its extended version [[5]](#ref-5). The sampler itself is unchanged: both networks stay frozen and only the guidance score is modified.

![Intermediate samples and classifier gradients at five timesteps with regularized guidance](/images/posts/overconfident-classifier-guidance/visual-check.jpg)

*With the regularizer, the classifier gradient stays spread over the image at every stage of denoising.*

## Experiments

We evaluate on ImageNet 128×128 with 250 DDPM [[6]](#ref-6) sampling steps and off-the-shelf ResNet classifiers, and report FID [[7]](#ref-7) (lower is better) together with precision and recall [[8]](#ref-8) (fidelity and diversity). The question is whether the regularizer improves the precision-recall trade-off, not just one metric at the expense of the other.

**Entropy vs. divergence** (10k samples, ResNet-50):

| Method | FID | Precision | Recall |
|:-------|----:|----------:|-------:|
| Temperature-scaled guidance [[4]](#ref-4) | 5.34 | 0.78 | 0.67 |
| Adaptive entropy guidance (ours) | 5.30 | 0.77 | 0.69 |
| Reverse-KL guidance (ours) | 5.12 | 0.78 | 0.68 |

Entropy regularization improves diversity and gives the highest recall. Reverse KL is class-aware, so it improves FID more strongly while keeping precision and recall competitive.

**Main comparison** (50k samples):

| Method | Classifier | FID | Precision | Recall |
|:-------|:-----------|----:|----------:|-------:|
| Classifier guidance [[1]](#ref-1) | Basic | 2.97 | 0.78 | 0.59 |
| Entropy-driven training [[2]](#ref-2) | Entropy-trained | 2.68 | 0.80 | 0.56 |
| Classifier-free guidance [[3]](#ref-3) | – | 2.43 | – | – |
| Temperature-scaled guidance [[4]](#ref-4) | ResNet-50 | 2.37 | 0.77 | 0.60 |
| Forward KL (ours) | ResNet-50 | 2.33 | 0.78 | 0.61 |
| Reverse KL (ours) | ResNet-50 | 2.29 | 0.78 | 0.61 |
| JS (ours) | ResNet-50 | 2.27 | 0.77 | 0.62 |
| Temperature-scaled guidance [[4]](#ref-4) | ResNet-101 | 2.19 | 0.79 | 0.58 |
| Forward KL (ours) | ResNet-101 | 2.17 | 0.80 | 0.59 |
| Reverse KL (ours) | ResNet-101 | 2.14 | 0.79 | 0.59 |
| JS (ours) | ResNet-101 | **2.13** | 0.79 | 0.60 |

All three divergences beat the temperature-scaled baseline with both classifiers, and in the same order each time: JS, then reverse KL, then forward KL. The ordering follows the mechanism. Forward KL is the most mode-seeking and has the highest precision of the three (0.80 with ResNet-101), reverse KL is more mode-covering, and JS gives the best fidelity-diversity trade-off, with the highest recall for each classifier at the baseline's precision. A stronger classifier helps too: ResNet-101 takes our best result from 2.27 to 2.13.

The same thing is visible in the gradients themselves:

![Samples and classifier gradients at five timesteps under standard guidance, temperature-scaled guidance, and reverse-KL regularized guidance](/images/posts/overconfident-classifier-guidance/gradient-comparison.jpg)

*Same seed, three guidance rules, with (b) the temperature-scaled baseline [[4]](#ref-4). The classifier gradient thins out in (a) and (b) but stays active across the image in (c).*

The extended version [[5]](#ref-5) has more. With ResNet-101, a fourth divergence, squared Hellinger, also beats the 2.19 baseline (FID 2.15), and JS beats it at all three divergence weights in the ablation (FID 2.16, 2.13 and 2.17 for $$\alpha$$ = 0.1, 0.09 and 0.08). The end-to-end sampling overhead of the regularizer is under 3%.

## Takeaways

1. Classifier guidance can lose its class-contrast signal when the classifier posterior saturates early.
2. Entropy regularization helps diversity but is not target-aware.
3. A smoothed-target $$f$$-divergence adds class-aware contrast directions at sampling time.
4. The divergence weight predicts the behavior: forward KL is precision-leaning, reverse KL is contrast-preserving, and JS is the best empirical trade-off.

## Links

- Paper: [IEEE Xplore](https://doi.org/10.1109/ISIT62367.2026.11654014)
- Extended version, *Enhancing Diffusion Model Guidance through Calibration and Regularization* (proofs, ablations, visual comparisons): [arXiv:2511.05844](https://arxiv.org/abs/2511.05844)
- Code, released with the extended version: [github.com/ajavid34/guided-info-diffusion](https://github.com/ajavid34/guided-info-diffusion)

## References

1. {: #ref-1} P. Dhariwal and A. Nichol, "Diffusion models beat GANs on image synthesis," *Advances in Neural Information Processing Systems*, vol. 34, pp. 8780–8794, 2021. [arXiv](https://arxiv.org/abs/2105.05233)
2. {: #ref-2} G. Zheng *et al.*, "Entropy-driven sampling and training scheme for conditional diffusion generation," in *European Conference on Computer Vision*, Springer, 2022, pp. 754–769. [arXiv](https://arxiv.org/abs/2206.11474)
3. {: #ref-3} J. Ho and T. Salimans, "Classifier-free diffusion guidance," *arXiv preprint arXiv:2207.12598*, 2022. [arXiv](https://arxiv.org/abs/2207.12598)
4. {: #ref-4} J. Ma *et al.*, "Elucidating the design space of classifier-guided diffusion generation," *arXiv preprint arXiv:2310.11311*, 2023. [arXiv](https://arxiv.org/abs/2310.11311)
5. {: #ref-5} S. A. Javid, A. Bagheri, and N. González-Prelcic, "Enhancing diffusion model guidance through calibration and regularization," *arXiv preprint arXiv:2511.05844*, 2025. [arXiv](https://arxiv.org/abs/2511.05844)
6. {: #ref-6} J. Ho, A. Jain, and P. Abbeel, "Denoising diffusion probabilistic models," *Advances in Neural Information Processing Systems*, vol. 33, pp. 6840–6851, 2020. [arXiv](https://arxiv.org/abs/2006.11239)
7. {: #ref-7} M. Heusel *et al.*, "GANs trained by a two-time-scale update rule converge to a local Nash equilibrium," *Advances in Neural Information Processing Systems*, vol. 30, 2017. [arXiv](https://arxiv.org/abs/1706.08500)
8. {: #ref-8} M. S. M. Sajjadi *et al.*, "Assessing generative models via precision and recall," *Advances in Neural Information Processing Systems*, vol. 31, 2018. [arXiv](https://arxiv.org/abs/1806.00035)
{: .references}
