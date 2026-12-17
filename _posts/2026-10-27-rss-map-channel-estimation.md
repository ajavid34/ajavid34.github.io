---
title: "Four Pilots and a Map: Channel Estimation and Prediction in the Upper Mid-Band"
tags: [Wireless, Research]
math: true
---

Before a base station can send you data efficiently, it has to know the *channel*: how the signal from each of its antennas is attenuated, delayed and phase-shifted on its way to each of yours. With many antennas on both sides (MIMO, for multiple-input multiple-output), that is a lot of numbers to learn.

Our paper in the *IEEE Transactions on Machine Learning in Communications and Networking* shows how far a handful of measurements can go when the network also has a map of the city, both for estimating the channel now and for predicting it a few steps ahead.

## Why this is hard

We work in the upper mid-band (roughly 7–24 GHz, also called FR3). The base station has a 24 × 24 array (576 antennas), the user is a vehicle with a 2 × 2 array, and the channel has 16 delay taps, so the channel $$\mathbf{H}$$ is a 16 × 4 × 576 complex tensor: 36,864 unknowns. We learn it from *pilots*, signals known to both sides. Pilots are overhead, so we want very few. Four things make that hard:

- **Underdetermined.** With 4 pilots there are far more unknowns than measurements, and classical estimators such as least squares (LS) perform poorly.
- **Low SNR.** Before beamforming is set up, pilots arrive at the raw signal-to-noise ratio, and FR3 path loss lowers it further.
- **Distribution shift.** A new band or a new site changes the channel statistics.
- **Mobility.** At 35–39 km/h and 15 GHz the channel stays roughly constant for only about 1 ms, so estimates age fast.

We measure quality with the normalized mean squared error (NMSE), in dB:

$$ \mathrm{NMSE} = \mathbb{E}\left[\frac{\lVert \mathbf{H} - \hat{\mathbf{H}} \rVert^2}{\lVert \mathbf{H} \rVert^2}\right] $$

An all-zeros estimate scores 0 dB, and −10 dB means the error carries 10% of the channel's energy. LS with 4 pilots at 0 dB SNR scores **+1.98 dB**, worse than answering zero.

## The idea: let the environment fill in what the pilots cannot

From a 3D model of a city, a ray tracer can compute how much power the base station delivers to each location. The result is a received signal strength (RSS) map:

![Top-down map of a few city blocks, with streets colored by received power and a base station marked near the center](/images/posts/rss-map-channel-estimation/rss-map-boston.png){: .figure-narrow}

*RSS map of our Boston scene at 15 GHz from ray tracing. Colors show received power (−110 to −40 dBm); the white shapes are buildings.*

The map does not give us the channel, but it tells us how much power should arrive near the user, which a few pilots cannot reveal. In a deployment it can come from a digital twin of the network. Our goal: refine a cheap LS estimate with the RSS map, so that 4 pilots are enough.

## How it works

![Diagram of a U-Net encoder and decoder with skip connections, an RSS map crop entering through cross-attention at the bottleneck, and a transformer in the latent space](/images/posts/rss-map-channel-estimation/architecture.png)

*The network: a coarse channel estimate goes in, the RSS map joins at the bottleneck, and a refined estimate comes out.*

**1. Coarse estimate.** Any cheap estimator can seed the network. Of three LS variants, LS on OFDM pilot subcarriers with interpolation (LS-OFDM) gives the best start.

**2. Map fusion.** We crop a 10 m × 10 m patch of the RSS map around the user's rough GPS position (3 m standard deviation). A U-Net encodes the coarse estimate. At its bottleneck, cross-attention lets the channel features query the map features, followed by a 5-layer transformer.

**3. Physics-informed loss.** The power implied by the estimated channel must match the power the map predicts:

$$ \mathcal{L} = \mathcal{L}_{\mathrm{NMSE}} + \zeta \, \mathbb{E}\left[\left(P_R^{\mathrm{EM}} - P_T \sum_{d=1}^{D} \lVert \hat{\mathbf{H}}_d \rVert_F^2\right)^2\right] $$

Here $$P_R^{\mathrm{EM}}$$ is the received power from the map, $$\hat{\mathbf{H}}_d$$ are the estimated channel taps, $$P_T$$ is the transmit power, and $$\zeta = 0.01$$. This term makes the model a physics-informed neural network (PINN).

**4. Multi-step decoder.** For moving users the channel ages while we estimate it, so the last decoder layer is widened to output $$L$$ future snapshots at once, from one coarse estimate and the same RSS crop. All $$L$$ snapshots come out in parallel in one forward pass, with no autoregressive error build-up.

## Estimation results

All experiments use ray-traced channels from Wireless InSite [[1]](#ref-1): a Boston scene (9,877 samples) and an urban canyon. Unless noted, results are for Boston at 15 GHz.

Starting from LS-OFDM at 0 dB SNR, the fewer the pilots, the more the refinement helps (NMSE in dB):

| Pilots | 512 | 128 | 32 | 8 | 4 | 2 |
|:--|--:|--:|--:|--:|--:|--:|
| Initial LS | −14.40 | −8.25 | −3.32 | +0.28 | +1.98 | +3.01 |
| Refined | −19.21 | −16.20 | −13.87 | −12.87 | −12.89 | −12.35 |
| Gain | 4.81 | 7.95 | 10.55 | 13.15 | 14.87 | 15.36 |

With 4 pilots we go from +1.98 dB to **−12.89 dB**: the error drops to about 5% of the channel's energy.

![Two line plots of NMSE in dB against SNR: on the left our method against five baselines, on the right two simple LS estimates before and after refinement](/images/posts/rss-map-channel-estimation/estimation-nmse-vs-snr.png)

*NMSE versus SNR (lower is better). Left: our method with 4 pilots against learned and compressed-sensing baselines. Right: two simpler LS estimates before and after refinement, with 64 pilots.*

On the left, the CNN [[2]](#ref-2) and the diffusion model [[3]](#ref-3) are our implementations of recent learned estimators, and OMP [[4]](#ref-4), SOMP [[5]](#ref-5) and Subspace Pursuit [[6]](#ref-6) get 64 pilots. At 0 dB SNR we beat the best baseline by about 5 dB, with 16 times fewer pilots than the OMP-type methods. On the right, the gain reaches 16.9 dB for LS with linear interpolation and 13.8 dB for LS with DFT denoising.

A few more numbers:

- **The map matters.** Masking the RSS input costs about 4 dB (from about −13 dB to about −9 dB), roughly one third of the total improvement.
- **So does the transformer.** Without it the NMSE is −9.77 dB instead of −12.89 dB.
- **It is fast.** One forward pass takes 11.12 ms on an RTX 4090, against 50.30 ms for the diffusion baseline.
- **It scales.** Retrained for 8 × 8 up to 24 × 24 arrays with 16 pilots, the NMSE stays within about 1.5 dB.

## Prediction results

For forecasting, consecutive snapshots are spaced slightly more than one coherence time apart, about 1 ms here. Users move at 39 km/h on average in Boston and 35 km/h in the canyon.

![Two line plots: NMSE in dB against prediction horizon L for the Boston and urban canyon scenes, and NMSE against SNR for horizons of 3, 4 and 5 steps](/images/posts/rss-map-channel-estimation/prediction-horizon-and-snr.png)

*Forecasting. Left: NMSE versus horizon L with 4 pilots at 0 dB SNR. Right: NMSE versus SNR in the urban canyon with 16 pilots.*

With 4 pilots at 0 dB SNR, the canyon goes from −13.5 dB one step ahead to about −8.5 dB five steps ahead. Boston, the more complex scene, is harder and ends at about −2 dB. With 16 pilots in the canyon, a five-step forecast reaches about −13 dB at 5 dB SNR, and three steps stay around −14 dB from −5 dB SNR upward. Speed costs about 1 dB per 10 km/h: in Boston, the NMSE moves from −6.11 dB at 30 km/h to −3.06 dB at 60 km/h.

One coarse estimate therefore covers several future snapshots, so pilots can be sent less often.

## New bands and new sites

We train on Boston at 15 GHz, then move the model (NMSE in dB, 4 pilots, 0 dB SNR):

| Transfer | Initial LS | Zero-shot | Fine-tuned |
|:--|--:|--:|--:|
| 15 GHz to 8 GHz (Boston) | +1.98 | −2.63 | −13.0 |
| Boston to urban canyon (15 GHz) | +1.23 | −4.43 | −25.0 |

Without any target data, the network already improves on LS by about 5 dB for the new band and 6 dB for the new site.

![Two line plots of NMSE in dB after fine-tuning for 20 and 100 epochs: against the fraction of 8 GHz training data on the left and against the number of urban canyon samples on the right](/images/posts/rss-map-channel-estimation/transfer-fine-tuning.png)

*Fine-tuning the Boston 15 GHz model (4 pilots, 0 dB SNR). Left: to 8 GHz, versus fraction of training data. Right: to the urban canyon, versus number of samples.*

Fine-tuning on the full 8 GHz set brings the model to about −13 dB, matching the 15 GHz result. In the canyon, 2,000 samples and 100 epochs reach −25 dB, better than on Boston itself, since the canyon is a simpler scene.

## Takeaways

- Four pilots and a map give −12.89 dB NMSE at 0 dB SNR: about 15 dB better than LS alone, and around 5 dB ahead of the best baseline.
- The same network moves across bands and sites with little fine-tuning.
- Estimation is a single 11 ms forward pass, and with a wider decoder the same architecture forecasts several snapshots for moving users.

## Links

- Paper: [RSS Map-Assisted MIMO Channel Estimation in the Upper Mid-Band Under Pilot Constraints](https://doi.org/10.1109/TMLCN.2026.3704874), IEEE TMLCN, vol. 4, pp. 1103–1119, 2026
- Code and datasets: [github.com/ajavid34/PINN_channel-estimation](https://github.com/ajavid34/PINN_channel-estimation)
- Earlier versions: ICASSP 2026 [[7]](#ref-7) ([arXiv](https://arxiv.org/abs/2511.05771)) and the NeurIPS 2025 AI4NextG workshop [[8]](#ref-8) ([OpenReview](https://openreview.net/pdf?id=r3plaU6DvW))

## References

1. {: #ref-1} Remcom, "Wireless InSite EM propagation software," 2022. [Link](https://www.remcom.com/wireless-insite-em-propagation-software)
2. {: #ref-2} M. Sattari *et al.*, "Full-duplex millimeter wave MIMO channel estimation: A neural network approach," *IEEE Transactions on Machine Learning in Communications and Networking*, vol. 2, pp. 1093–1108, 2024. [DOI](https://doi.org/10.1109/TMLCN.2024.3432865)
3. {: #ref-3} X. Zhou *et al.*, "Generative diffusion models for high dimensional channel estimation," *IEEE Transactions on Wireless Communications*, vol. 24, no. 7, pp. 5840–5854, 2025. [DOI](https://doi.org/10.1109/TWC.2025.3549592)
4. {: #ref-4} J. A. Tropp and A. C. Gilbert, "Signal recovery from random measurements via orthogonal matching pursuit," *IEEE Transactions on Information Theory*, vol. 53, no. 12, pp. 4655–4666, 2007. [DOI](https://doi.org/10.1109/TIT.2007.909108)
5. {: #ref-5} Z. Gao *et al.*, "Channel estimation for millimeter-wave massive MIMO with hybrid precoding over frequency-selective fading channels," *IEEE Communications Letters*, vol. 20, no. 6, pp. 1259–1262, 2016. [DOI](https://doi.org/10.1109/LCOMM.2016.2555299)
6. {: #ref-6} W. Dai and O. Milenkovic, "Subspace pursuit for compressive sensing signal reconstruction," *IEEE Transactions on Information Theory*, vol. 55, no. 5, pp. 2230–2249, 2009. [DOI](https://doi.org/10.1109/TIT.2009.2016006)
7. {: #ref-7} S. A. Javid and N. González-Prelcic, "Environment-aware MIMO channel estimation in pilot-constrained upper mid-band systems," in *Proc. IEEE International Conference on Acoustics, Speech and Signal Processing (ICASSP)*, 2026, pp. 21201–21205. [arXiv](https://arxiv.org/abs/2511.05771)
8. {: #ref-8} A. Javid and N. González-Prelcic, "Physics-informed neural networks for wireless channel estimation with limited pilot signals," in *NeurIPS 2025 Workshop on AI and ML for Next-Generation Wireless Communications and Networking (AI4NextG)*, 2025. [OpenReview](https://openreview.net/pdf?id=r3plaU6DvW)
{: .references}
