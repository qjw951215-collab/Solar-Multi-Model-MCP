#ifndef SOLAR_BREEZE_VOICE_BRIDGE_H
#define SOLAR_BREEZE_VOICE_BRIDGE_H
#include <stdint.h>
#include <stddef.h>
#ifdef __cplusplus
extern "C" {
#endif
typedef int32_t (*SolarBreezeCancellation)(void *);
typedef struct {
    float *samples;
    size_t count;
    int32_t sample_rate;
} SolarBreezeAudio;
int32_t solar_breeze_synthesize(const char *model_directory, const char *utf8_text,
    SolarBreezeCancellation cancellation, void *context, SolarBreezeAudio *out);
/* Select 2 (thermal-conservative) or 4 (fast) threads. Other values use 2.
   Voice, model weights, ten flow steps and PCM format are unchanged. */
int32_t solar_breeze_synthesize_with_threads(const char *model_directory, const char *utf8_text,
    int32_t threads, SolarBreezeCancellation cancellation, void *context, SolarBreezeAudio *out);
/* flow_steps=5 only for explicit speed preference; otherwise use ten. */
int32_t solar_breeze_synthesize_with_options(const char *model_directory, const char *utf8_text,
    int32_t threads, int32_t flow_steps, SolarBreezeCancellation cancellation, void *context, SolarBreezeAudio *out);
/* Synthesize two independent clauses in order, reusing one graph per phase.
   Both outputs are initialized empty and owned by the caller only on success. */
int32_t solar_breeze_synthesize_group(const char *model_directory, const char *first_text, const char *second_text,
    int32_t threads, int32_t flow_steps, SolarBreezeCancellation cancellation, void *context,
    SolarBreezeAudio *first_out, SolarBreezeAudio *second_out);
void solar_breeze_free(float *samples);
#ifdef __cplusplus
}
#endif
#endif
