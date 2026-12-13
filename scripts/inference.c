// zig cc -target wasm32-freestanding -O3 -msimd128 -nostdlib -Wl,--no-entry -Wl,--export-dynamic -Wl,--strip-all scripts/inference.c -o out/inference.wasm
#include <wasm_simd128.h>
#define API __attribute__((visibility("default")))
static float weights[230000],a[110000],b[110000],scores[14];
static unsigned char gray[288000];
API float *parameters(void){return weights;}
API unsigned char *pixels(void){return gray;}

// NHWC, batch normalization folded into each convolution.
API float *infer(int guard,int offset){
 int cards[]={1,24,48,64,96},ring[]={1,16,24,40,48};
 int *dims=guard?ring:cards,n=guard?80:64;
 float *w=weights+offset,mean=0,var=0;
 if(guard){
  for(int i=0;i<n*n;i++)a[i]=__builtin_fmaxf(0,gray[i]/255.f-.42f)*w[i];
  w+=n*n;
 }else{
  for(int i=0;i<n*n;i++)mean+=gray[i]/255.f;
  mean/=n*n;
  for(int i=0;i<n*n;i++){a[i]=gray[i]/255.f-mean;var+=a[i]*a[i];}
  float inv=1/__builtin_sqrtf(var/(n*n)+.00001f);
  for(int i=0;i<n*n;i++)a[i]*=inv;
 }
 for(int layer=0;layer<4;layer++){
  int in=dims[layer],out=dims[layer+1];
  for(int y=0;y<n;y++)for(int x=0;x<n;x++){
   float *dst=b+(y*n+x)*out;
   for(int j=0;j<out;j++)dst[j]=w[j];
   for(int dy=-1;dy<=1;dy++)for(int dx=-1;dx<=1;dx++){
    if((unsigned)(x+dx)>=n||(unsigned)(y+dy)>=n)continue;
    float *src=a+((y+dy)*n+x+dx)*in;
    float *kernel=w+out+((dy+1)*3+dx+1)*in*out;
    for(int k=0;k<in;k++,kernel+=out){
     v128_t v=wasm_f32x4_splat(src[k]);
     for(int j=0;j<out;j+=4)
      wasm_v128_store(dst+j,wasm_f32x4_add(wasm_v128_load(dst+j),wasm_f32x4_mul(v,wasm_v128_load(kernel+j))));
    }
   }
  }
  for(int y=0;y<n;y+=2)for(int x=0;x<n;x+=2)for(int j=0;j<out;j+=4){
   float *p=b+(y*n+x)*out+j;
   v128_t m=wasm_f32x4_splat(0);
   for(int i=0;i<4;i++)m=wasm_f32x4_pmax(m,wasm_v128_load(p+((i/2)*n+i%2)*out));
   wasm_v128_store(a+((y/2)*(n/2)+x/2)*out+j,m);
  }
  w+=out*(1+9*in);n/=2;
 }
 int classes=guard?2:14;
 for(int i=0;i<classes;i++){
  int len=n*n*dims[4];
  float sum=w[i];
  for(int j=0;j<len;j++)sum+=a[j]*w[classes+i*len+j];
  scores[i]=sum;
 }
 return scores;
}

// Normalized caption correlation with a coarse scan and local refinement.
static float corr(float *patch,int width,int height,int x,int y,int stride){
 float s=0,q=0,t=0,r=0,d=0,count=0;
 for(int i=0;i<height;i+=stride)for(int j=0;j<width;j+=stride){
  float v=gray[(y+i)*288+x+j],u=patch[i*width+j];
  s+=v;q+=v*v;t+=u;r+=u*u;d+=u*v;count++;
 }
 float den=(q-s*s/count)*(r-t*t/count);
 return den>1?(d-s*t/count)/__builtin_sqrtf(den):0;
}
API float *locate(int offset,int width,int height,int low,int high){
 float *patch=weights+offset,best=-2;
 int bx=43,by=low;
 for(int y=low;y<=high-height;y+=2)for(int x=43;x<=242-width;x+=2){
  float v=corr(patch,width,height,x,y,3);
  if(v>best){best=v;bx=x;by=y;}
 }
 scores[0]=-2;
 for(int y=by-2;y<=by+2;y++)for(int x=bx-2;x<=bx+2;x++){
  float v=corr(patch,width,height,x,y,1);
  if(v>scores[0]){scores[0]=v;scores[1]=x+width*.5f;scores[2]=y+height*.5f;}
 }
 return scores;
}
