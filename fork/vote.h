// SPDX-License-Identifier: AGPL-3.0-only
// Native NoTorch for the measurement. Portable C replay mirrors its FP32 forward pass.
static int fork_enable, log_ballots;
static unsigned active_fork = 15;
static float bank[1876];
static const char *quote_text;
static int fork_quote(const char *text) {
    return quote_text && !strcmp(text,quote_text);
}
static unsigned long forks,redirected,exits[5];
static double gates_used[4];
static size_t nscored;
static int first_cut;
static void fork_setup(const char *line,size_t turn){
    static int opened;
    if(!opened){
        const char *audit=getenv("FORK_BALLOTS");
        log_ballots=audit && !strcmp(audit,"1");
        const char *mask=getenv("FORK_OMIT"), *file=getenv("FORK_WEIGHTS");
        if (!file) die("missing FORK weights");
        if (mask && *mask) {
            if (mask[0]<'1' || mask[0]>'4' || mask[1]) die("invalid FORK omission");
            active_fork ^= 1u << (mask[0]-'1');
        }
        const char *active=getenv("FORK_ACTIVE");
        if (active && *active) {
            if (mask && *mask) die("conflicting FORK masks");
            active_fork=0;
            for (const char *s=active; *s; s++) {
                if (*s<'1' || *s>'4' || (s!=active && *s<=s[-1])) die("invalid FORK roster");
                active_fork |= 1u << (*s-'1');
            }
            fprintf(stderr,"roster %s\n",active);
        }
        const char *cite=getenv("FORK_QUOTE");
        if (cite && *cite) {
            if (strcmp(cite,"1") || !nt || train[nt-1].source!=row) die("missing quote");
            quote_text=train[nt-1].a;
        }
        FILE *p=fopen(file,"rb");
        if(!p||fread(bank,sizeof bank,1,p)!=1||fgetc(p)!=EOF)die("bad FORK weights");
        fclose(p);opened=1;
    }
    (void)turn;fork_question(line);
    forks=redirected=nscored=0;first_cut=0;
    memset(exits,0,sizeof exits);memset(gates_used,0,sizeof gates_used);
}
#ifdef FORK_NATIVE
extern int doe_score(const float*,const float*,int,float*);
#else
static int doe_score(const float *w,const float *x,int n,float *out){
    for(int k=0;k<n;k++,x+=24,out+=9){
        float top=-INFINITY,total=0;out[0]=0;
        for(int e=0;e<4;e++){
            float g=w[1824+e],mem=0,v=0;
            for(int i=0;i<24;i++)g+=w[1728+i*4+e]*x[i];
            for(int j=e*16;j<(e+1)*16;j++){
                float y=w[1536+j];
                for(int i=0;i<24;i++)y+=w[i*64+j]*x[i];
                float h=tanhf(y);
                mem+=h*w[1664+j];v+=h*w[1600+j];
            }
            out[1+e]=g+mem;out[5+e]=v;top=fmaxf(top,g+mem);
        }
        for(int e=0;e<4;e++)total+=(out[1+e]=expf(out[1+e]-top));
        for(int e=0;e<4;e++)out[0]+=(out[1+e]/=total)*out[5+e];
        if(!isfinite(out[0]))return -1;
    }
    return 0;
}
#endif
static size_t fork_pick(const double *m,size_t k,double r){
    for(size_t i=0;i<k;i++)if((r-=m[i])<=0)return i;
    return k-1;
}
// Retain the selected proposals and their relative gate mass.
// Keep gate telemetry before masking so it can be compared to actual influence.
static float roster_score(const float *v, unsigned mask) {
    double total=0, weighted=0;
    for (int e=0;e<4;e++) {
        if (!(mask & (1u<<e))) continue;
        total+=v[1+e];
        weighted+=(double)v[1+e]*v[5+e];
    }
    if (!(total>0) || !isfinite(weighted)) die("empty surviving gate");
    return (float)(weighted/total);
}
static double fork_change(const uint32_t *em,size_t n,int level,size_t k,double *mass,double total,double draw) {
    static float x[MAX_CAND*24],result[MAX_CAND*9];
    if(n<3||k<2||k>MAX_CAND||level<1||level>4)die("fork bounds");
    forks++;exits[level]++;nscored+=k;
    for(size_t i=0;i<k;i++){
        float *v=x+i*24;
        fork_features(em,n,ccbuf[i],level,k,v);
        for(int j=0;j<24;j++)v[j]=(v[j]-bank[j])/bank[24+j];
    }
    if(doe_score(bank+48,x,(int)k,result))die("bad fork vote");
    size_t old=fork_pick(mass,k,total*draw);
    double mean=0,next=0;
    for(size_t i=0;i<k;i++){
        if (active_fork!=15) result[9*i]=roster_score(result+9*i,active_fork);
        mean+=result[9*i]/(double)k;
        for(int e=0;e<4;e++)gates_used[e]+=result[i*9+1+e];
    }
    // Same random number, same allowed exits. Bound each change to [1/2, 2].
    for(size_t i=0;i<k;i++)next+=(mass[i]*=exp2(tanh((result[9*i]-mean)/2.0)));
    size_t now=fork_pick(mass,k,next*draw);
    if(old!=now){
        redirected++;
        if(!first_cut){
            fprintf(stderr,"cut %d %zu %zu %u %u\n",level,n,k,ccbuf[old].tok,ccbuf[now].tok);
            first_cut=1;
        }
    }
    if(!(next>0)||!isfinite(next))die("nonfinite fork");
    return next;
}
static void fork_report(size_t turn){
    fprintf(stderr,"fork %zu %lu %lu %lu %lu %zu %.10g %.10g %.10g %.10g\n",turn,forks,redirected,
        exits[3],exits[4],nscored,gates_used[0],gates_used[1],gates_used[2],gates_used[3]);
}
static void answer_vote(double *r,const char *s,size_t turn,int k){
    char line[64],*end;
    printf("vote %zu %d %s\n",turn,k,s);fflush(stdout);
    if(!fgets(line,sizeof line,stdin))die("missing VOTE");
    double f=strtod(line,&end);
    if(*end!='\n'||!isfinite(f)||f<0.5||f>2)die("bad VOTE");
    if(log_ballots)fprintf(stderr,"ballot %zu %d %.17g\n",turn,k,*r);
    *r*=f;
}
