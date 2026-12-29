// SPDX-License-Identifier: AGPL-3.0-only
// Inserted into the local Leo2 translation unit just above step().
static unsigned char fork_cue[BINS];
static void fork_question(const char *q){
    memset(fork_cue,0,sizeof fork_cue);
    for(;*q;q++)fork_cue[gram(q)]=1;
}
static unsigned fork_freq(const uint64_t *table,size_t total,uint64_t key) {
    size_t i,j;
    key_range(table,total,key,0,&i,&j);
    return (unsigned)(j-i);
}
static int fork_letter(unsigned c) {return (c>='a'&&c<='z')||(c>='A'&&c<='Z');}
// The same 24 numbers for a teacher continuation and an actual choice.
// Never expose a row, a label, a unit ID or any unseen future text.
static void fork_features(const uint32_t *p,size_t n, CC c,int level, size_t count,float *x){
    uint32_t u=c.tok,a=p[n-1],b=p[n-2],d=p[n-3];
    unsigned end=u==EOS,length=end?0:exp_lenv[u],first=end?0:exp_pool[exp_off[u]],last=end?0:last_byte(u);
    double single=end?nt:n1[u];
    unsigned f2=fork_freq(tbl_bi,n_bi,((uint64_t)a<<16)|u);
    unsigned f3=fork_freq(tbl_tri,n_tri,((uint64_t)b<<32)|((uint64_t)a<<16)|u);
    unsigned span=fork_freq(across,n_quad,((uint64_t)d<<16)|u);
    unsigned recent=0,first3=0;
    for(size_t j=n>12?n-12:0;j<n;j++) recent+=p[j]==u;
    for(size_t j=0;j<3;j++) first3+=p[j]==u;
    unsigned matches=0,all=0;
    uint32_t key=0;
    const unsigned char *z=exp_pool+exp_off[a];
    for(unsigned j=exp_lenv[a]>2?exp_lenv[a]-2:0;j<exp_lenv[a];j++)
        key=(key<<8)|lower_byte(z[j]);
    for(unsigned j=0;j<length;j++){
        key=((key<<8)|lower_byte(exp_pool[exp_off[u]+j]))&0xffffff;
        if(exp_lenv[a]+j>=2){matches+=fork_cue[pair_hash(key)%BINS];all++;}
    }
    double pair=log1p(f2),tri=log1p(f3),global=log1p(single);
    x[0]=log1p(c.cnt);x[1]=log1p(count);x[2]=level;x[3]=global;
    x[4]=pair;x[5]=tri;x[6]=pair-global;x[7]=tri-pair;
    x[8]=log1p(span);x[9]=log1p(n);x[10]=recent;x[11]=first3;
    x[12]=length;x[13]=end;x[14]=!end&&ends_sentence(u);
    x[15]=first==' ';x[16]=last==' ';x[17]=fork_letter(first)&&fork_letter(last_byte(a));
    x[18]=first>='A'&&first<='Z';x[19]=!end&&!fork_letter(first)&&first!=' ';
    x[20]=matches;x[21]=all?(double)matches/all:0;
    x[22]=log1p(fork_freq(tbl_bi,n_bi,((uint64_t)p[0]<<16)|u));
    x[23]=log1p(fork_freq(tbl_bi,n_bi,((uint64_t)p[n-3]<<16)|u));
}
#ifdef FORK_TRAIN
// Answers assigned to training labels or evaluation labels never supply counts.
static void fork_read_split(void){
    const char *name=getenv("SPLIT_PATH");
    if(!name)die("missing split");
    FILE *in=fopen(name,"rb");
    if(!in||fread(fork_part+1,1,row,in)!=row||fgetc(in)!=EOF)die("invalid split");
    fclose(in);
}
#include "audit.h"
static void fork_panels(void){
    if(getenv("FORK_AUDIT")){fork_test();return;}
    uint64_t totals[3]={0};
    for(size_t i=0;i<nt;i++){
        Pair *p=train+i;
        int split=fork_part[p->source];
        if(!split)continue;
        if(split>2)die("invalid label partition");
        fork_question(p->q);
        size_t first=0,eligible=0;
        for(size_t j=3;j<p->n && eligible<20;j++){
            if(ends_sentence(p->tape[j-1]))first=j;
            if(j-first<3)continue;
            uint32_t u=p->tape[j];
            for(int level=4;level>=2;level--){
                size_t k=support_collect(p->tape+first,j-first,level);
                if(k<4)continue;
                size_t target=0;
                while(target<k && ccbuf[target].tok!=u)target++;
                if(target==k)continue;
                CC tmp=ccbuf[0];ccbuf[0]=ccbuf[target];ccbuf[target]=tmp;
                for(int b=1;b<4;b++){
                    size_t s=b+rng_next()%(k-b);
                    tmp=ccbuf[b];ccbuf[b]=ccbuf[s];ccbuf[s]=tmp;
                }
                float buf[96];
                for(int b=0;b<4;b++)fork_features(p->tape+first,j-first,ccbuf[b],level,k,buf+b*24);
                uint32_t tags[4]={(unsigned)split,p->source,(unsigned)level,(unsigned)k};
                if(fwrite(tags,sizeof tags,1,stdout)!=1||fwrite(buf,sizeof buf,1,stdout)!=1)die("panel write");
                eligible++;totals[split]++;
                break;
            }
        }
    }
    fprintf(stderr,"fork panels train=%llu test=%llu\n",(unsigned long long)totals[1],(unsigned long long)totals[2]);
}
#else
#include "vote.h"
#endif
