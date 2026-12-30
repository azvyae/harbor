// The heartbeat of a screen for scripts/hidden-desktop.sh. Safari's engine asks the graphics driver when the screen
// draws. A hidden desktop has no such screen, so the engine would keep to 60 pictures a second. Preloaded into it, this
// points to the first screen that is plugged in, on or off, and beats HIDDEN_HZ times a second.
#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdint.h>
#include <stdlib.h>
#include <time.h>

typedef struct { int count_fbs; uint32_t *fbs; int count_crtcs; uint32_t *crtcs; } Resources;
typedef struct { uint32_t id, encoder; uint32_t type, type_id; int connection; uint32_t width_mm, height_mm; int subpixel; int count_modes; void *modes; int count_props; uint32_t *props; uint64_t *values; int count_encoders; uint32_t *encoders; } Connector;
typedef struct { uint32_t id, type, crtc; } Encoder;

static uint32_t crtc;

int gdk_monitor_get_width_mm(void *monitor) { return 1; }
int gdk_monitor_get_height_mm(void *monitor) { return 1; }

Resources *drmModeGetResources(int fd) {
  Resources *r = ((Resources * (*)(int)) dlsym(RTLD_NEXT, "drmModeGetResources"))(fd);
  if (r && r->count_crtcs) crtc = r->crtcs[0];
  return r;
}
Connector *drmModeGetConnector(int fd, uint32_t id) {
  Connector *c = ((Connector * (*)(int, uint32_t)) dlsym(RTLD_NEXT, "drmModeGetConnector"))(fd, id);
  if (c && c->connection == 1) {
    c->width_mm = c->height_mm = 1;
    if (!c->encoder && c->count_encoders) c->encoder = c->encoders[0];
  }
  return c;
}
Encoder *drmModeGetEncoder(int fd, uint32_t id) {
  Encoder *e = ((Encoder * (*)(int, uint32_t)) dlsym(RTLD_NEXT, "drmModeGetEncoder"))(fd, id);
  if (e && !e->crtc) e->crtc = crtc;
  return e;
}
int drmWaitVBlank(int fd, void *request) {
  long beat = 1000000000L / atoi(getenv("HIDDEN_HZ") ?: "60");
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  t.tv_nsec = (t.tv_nsec / beat + 1) * beat;
  if (t.tv_nsec >= 1000000000L) t.tv_nsec -= 1000000000L, t.tv_sec++;
  clock_nanosleep(CLOCK_MONOTONIC, TIMER_ABSTIME, &t, NULL);
  return 0;
}
