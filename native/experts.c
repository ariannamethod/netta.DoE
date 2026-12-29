// FP32 AMWF VOTE forward pass and grouped ranking loss.
// Python supplies normalized rows. The wire order is shared with the JS reader.
#include "notorch.h"
#include <stdio.h>
#include <string.h>

enum { D=24, E=4, W=16, H=E*W, N=1828, OUTPUT=1+2*E };
enum { READ=0, BIAS=D*H, WRITE=BIAS+H, MEMORY=WRITE+H,
       INPUT=MEMORY+H, OFFSET=INPUT+D*E };
_Static_assert(OFFSET+E == N, "VOTE parameter layout");
_Static_assert(sizeof(float)==4, "AMWF uses float32");

typedef struct {
    float read[H*D], input[E*D];
    const float *p;
} Model;

typedef struct {
    float h[H], gate[E+2], proposal[E], score;
} Pass;

// Transpose AMWF input-major matrices once per batch for NoTorch.
static void unpack(Model *m, const float *p) {
    m->p=p;
    for (int i=0;i<D;i++) {
        for (int j=0;j<H;j++) m->read[j*D+i]=p[READ+i*H+j];
        for (int e=0;e<E;e++) m->input[e*D+i]=p[INPUT+i*E+e];
    }
}

static int forward(const Model *m, const float *x, Pass *a) {
    const float *p=m->p;
    const float live[E]={1,1,1,1}, zero=0;
    float pre[H], input[E], memory[E];
    if (nt_linear_values(m->read,p+BIAS,x,H,D,pre) ||
        nt_tanh_values(pre,H,a->h) ||
        nt_linear_values(m->input,p+OFFSET,x,E,D,input)) return -1;
    for (int e=0;e<E;e++) {
        const float *h=a->h+e*W;
        if (nt_linear_values(p+WRITE+e*W,&zero,h,1,W,a->proposal+e) ||
            nt_linear_values(p+MEMORY+e*W,&zero,h,1,W,memory+e)) return -1;
    }
    // Dense vote. Every expert participates in every candidate.
    if (nt_parliament_elect_values(input,memory,live,E,E,0,a->gate)) return -1;
    a->score=0;
    for (int e=0;e<E;e++) a->score+=a->proposal[e]*a->gate[e];
    return isfinite(a->score) ? 0 : -1;
}

static int backward(const Model *m, const float *x, const Pass *a, float dy, float *grad) {
    float dl[E], dh[H], dz[H], vjp[H*D+H+D];
    for (int e=0;e<E;e++) {
        const float du=dy*a->gate[e];
        dl[e]=du*(a->proposal[e]-a->score);
        for (int j=e*W;j<(e+1)*W;j++) {
            grad[WRITE+j]+=du*a->h[j];
            grad[MEMORY+j]+=dl[e]*a->h[j];
            dh[j]=du*m->p[WRITE+j]+dl[e]*m->p[MEMORY+j];
        }
    }
    if (nt_tanh_vjp_values(a->h,dh,H,dz) ||
        nt_linear_vjp_values(m->read,x,dz,H,D,vjp)) return -1;
    for (int j=0;j<H;j++) {
        grad[BIAS+j]+=vjp[H*D+j];
        for (int i=0;i<D;i++) grad[READ+i*H+j]+=vjp[j*D+i];
    }
    if (nt_linear_vjp_values(m->input,x,dl,E,D,vjp)) return -1;
    for (int e=0;e<E;e++) {
        grad[OFFSET+e]+=vjp[E*D+e];
        for (int i=0;i<D;i++) grad[INPUT+i*E+e]+=vjp[e*D+i];
    }
    return 0;
}

// One intact answer at index zero per group. Return mean cross entropy.
int doe_loss(const float *p, const float *features, int groups, int k,
             float *loss, float *grad) {
    if (!p || !features || !loss || !grad || groups<1 || groups>65536 ||
        (k!=4 && k!=5)) return -1;
    Model m;
    unpack(&m,p);
    memset(grad,0,N*sizeof(float));
    double total=0;
    for (int b=0;b<groups;b++) {
        Pass a[5];
        float maximum=-INFINITY, prob[5], sum=0;
        const float *row=features+b*k*D;
        for (int j=0;j<k;j++) {
            if (forward(&m,row+j*D,a+j)) return -1;
            maximum=fmaxf(maximum,a[j].score);
        }
        for (int j=0;j<k;j++) {
            prob[j]=expf(a[j].score-maximum);
            sum+=prob[j];
        }
        total+=log(sum)+maximum-a[0].score;
        for (int j=0;j<k;j++)
            if (backward(&m,row+j*D,a+j,(prob[j]/sum-(j==0))/groups,grad)) return -1;
    }
    *loss=(float)(total/groups);
    for (int i=0;i<N;i++) if (!isfinite(grad[i])) return -1;
    return isfinite(*loss) ? 0 : -1;
}

int doe_score(const float *p, const float *features, int rows, float *out) {
    if (!p || !features || !out || rows<1 || rows>65536) return -1;
    Model m;
    unpack(&m,p);
    for (int i=0;i<rows;i++,out+=OUTPUT) {
        Pass a;
        if (forward(&m,features+i*D,&a)) return -1;
        out[0]=a.score;
        memcpy(out+1,a.gate,E*sizeof(float));
        memcpy(out+1+E,a.proposal,E*sizeof(float));
    }
    return 0;
}

#ifdef DOE_CLI
// One process per turn. stdin contains VOTE followed by raw feature rows.
int main(void) {
    const unsigned short one=1;
    float w[N+2*D], x[D], out[OUTPUT];
    if (!*(const unsigned char *)&one || fread(w,1,sizeof w,stdin)!=sizeof w) return 1;
    size_t n;
    while ((n=fread(x,1,sizeof x,stdin))) {
        if (n!=sizeof x) return 1;
        for (int i=0;i<D;i++) {
            if (!isfinite(w[D+i]) || w[D+i]<=0) return 1;
            x[i]=(x[i]-w[i])/w[D+i];
        }
        if (doe_score(w+2*D,x,1,out) || fwrite(out,1,sizeof out,stdout)!=sizeof out) return 1;
    }
    return ferror(stdin) || fflush(stdout)!=0;
}
#endif
