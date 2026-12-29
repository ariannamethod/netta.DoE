// Evaluate only at forks with two or more continuations. No artificial rivals.
static void fork_test(void) {
    for(size_t i=0;i<nt;i++){
        Pair *p=train+i;
        if(fork_part[p->source]!=2)continue;
        fork_question(p->q);
        size_t start=0;
        for(size_t j=1;j<p->n;j++){
            if(ends_sentence(p->tape[j-1]))start=j;
            if(j-start<3)continue;
            for(int level=4;level>=3;level--){
                size_t k=support_collect(p->tape+start,j-start,level);
                if(k<2)continue;
                size_t target=0;
                while(target<k&&ccbuf[target].tok!=p->tape[j])target++;
                if(target==k)continue;
                uint32_t hdr[4]={p->source,(unsigned)level,(unsigned)k,(unsigned)target};
                if(fwrite(hdr,sizeof hdr,1,stdout)!=1)die("audit header");
                for(size_t b=0;b<k;b++){
                    float buf[24];fork_features(p->tape+start,j-start,ccbuf[b],level,k,buf);
                    if(fwrite(buf,sizeof buf,1,stdout)!=1)die("audit write");
                }
                break;
            }
        }
    }
}
