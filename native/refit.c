// Each fit owns one CPU tape. Python supplies the panels and their order.
// NoTorch owns the six parameter tensors, Adam moments and Chuck's lifetime.
#include "chuck_architect.h"
#include <string.h>

enum { PARAMS=1828, FEATURES=24, TENSORS=6 };
static const int sizes[TENSORS]={24*64,64,64,64,24*4,4};
int doe_loss(const float *, const float *, int, int, float *, float *);

typedef struct {
    float p[PARAMS];
    int architect;
    nt_chuck_architect life;
} doe_fit;

void doe_end(doe_fit *fit) {
    if (fit) {
        nt_tape_destroy();
        free(fit);
    }
}

doe_fit *doe_begin(const float *params, int architect) {
    if (!params || nt_tape_is_active()) return NULL;
    doe_fit *fit=calloc(1,sizeof *fit);
    if (!fit) return NULL;
    fit->architect=architect;
    memcpy(fit->p,params,sizeof fit->p);
    nt_tape_start();
    if (architect) {
        nt_chuck_architect_config config;
        nt_chuck_architect_config_default(&config);
        config.mode=NT_CHUCK_ARCHITECT_LEARNED;
        config.limits.enabled_actions=NT_CHUCK_ACTION_BIT(NT_CHUCK_ACTION_HOLD) |
            NT_CHUCK_ACTION_BIT(NT_CHUCK_ACTION_BRAKE) | NT_CHUCK_ACTION_BIT(NT_CHUCK_ACTION_PUSH);
        if (nt_chuck_architect_init(&fit->life,&config)) goto fail;
    }
    nt_tape *tape=nt_tape_get();
    int offset=0;
    for (int i=0;i<TENSORS;i++) {
        nt_tensor *t=nt_tensor_new(sizes[i]);
        if (!t) goto fail;
        memcpy(t->data,params+offset,sizes[i]*sizeof(float));
        int idx=nt_tape_param(t);
        nt_tensor_free(t);
        if (idx!=i || tape->entries[i].slot!=i || !tape->adam[i].m || !tape->adam[i].v) goto fail;
        tape->entries[i].grad=nt_tensor_new(sizes[i]);
        if (!tape->entries[i].grad) goto fail;
        offset+=sizes[i];
    }
    if (offset==PARAMS) return fit;
fail:
    doe_end(fit);
    return NULL;
}

// Evaluate a Chuck action on the exact batch used for its decision.
int doe_step(doe_fit *fit, const float *x, int batch, int k, float lr,
             float *out, float *receipt) {
    if (!fit || !x || !out || !receipt || batch<1 || batch>128 ||
        !isfinite(lr) || lr<=0 || !nt_tape_is_active()) return -1;
    float grad[PARAMS], before;
    if (doe_loss(fit->p,x,batch,k,&before,grad)) return -2;
    nt_tape *tape=nt_tape_get();
    int offset=0;
    for (int i=0;i<TENSORS;i++) {
        memcpy(tape->entries[i].grad->data,grad+offset,sizes[i]*sizeof(float));
        offset+=sizes[i];
    }
    nt_chuck_architect_decision decision;
    if (fit->architect) {
        if (nt_chuck_architect_step(&fit->life,lr,before,&decision)) return -3;
    } else nt_tape_adam_step(lr);
    offset=0;
    for (int i=0;i<TENSORS;i++) {
        memcpy(fit->p+offset,tape->entries[i].output->data,sizes[i]*sizeof(float));
        offset+=sizes[i];
    }
    for (int i=0;i<PARAMS;i++) if (!isfinite(fit->p[i])) return -4;
    receipt[0]=before;
    if (fit->architect) {
        nt_chuck_architect_receipt feedback;
        if (doe_loss(fit->p,x,batch,k,receipt+1,grad) ||
            nt_chuck_architect_feedback(&fit->life,receipt[1],&feedback) ||
            !feedback.learned || feedback.nonfinite) return -5;
        receipt[2]=decision.action.kind;
        receipt[3]=feedback.reward;
    }
    memcpy(out,fit->p,sizeof fit->p);
    return 0;
}
