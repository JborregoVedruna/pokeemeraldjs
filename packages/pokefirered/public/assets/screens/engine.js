"use strict";
const U8=new Uint8Array(memory),S8=new Int8Array(memory),U16=new Uint16Array(memory),S16=new Int16Array(memory),U32=new Uint32Array(memory),S32=new Int32Array(memory),F32=new Float32Array(memory),F64=new Float64Array(memory);
let SP=262128;
const copy=(d,s,n)=>{U8.copyWithin(d,s,s+n);return d;};
const zero=(d,n)=>{U8.fill(0,d,d+n);};
function f_Alloc_(size$0,location$1){let p$2;
p$2=f_AllocInternal_19(S32[65536],size$0,location$1);
if(!p$2){{H.FatalfCrashScreen((H.__builtin_return_address(0)|0),2097208,0,0,location$1,size$0);}}
{const r=p$2;return r;}
}
function f_AllocInternal_19(heapStart$0,size$1,location$2){let pos$3,head$4,splitBlock$5,foundBlockSize$6;
pos$3=heapStart$0;
head$4=pos$3;
if(((size$1&3)>>>0)){(size$1=(Math.imul(4,((size$1/4>>>0)+1>>>0))>>>0));}
for(;;){{if(!((U8[pos$3]&1))){{(foundBlockSize$6=((U32[(pos$3+4)>>2]&262143)>>>0));
if((foundBlockSize$6>=size$1)){{if(((foundBlockSize$6-size$1>>>0)<32)){{(U8[pos$3]=U8[pos$3]&-2|(1&1)<<0);}}else {{(foundBlockSize$6=(foundBlockSize$6-16>>>0));
(foundBlockSize$6=(foundBlockSize$6-size$1>>>0));
(splitBlock$5=((pos$3+16)+size$1));
(U8[pos$3]=U8[pos$3]&-2|(1&1)<<0);
(U32[(pos$3+4)>>2]=U32[(pos$3+4)>>2]&-262144|(size$1&262143)<<0);
f_PutMemBlockHeader(splitBlock$5,pos$3,S32[(pos$3+12)>>2],foundBlockSize$6);
(S32[(pos$3+12)>>2]=splitBlock$5);
if((S32[(splitBlock$5+12)>>2]!==head$4)){(S32[(S32[(splitBlock$5+12)>>2]+8)>>2]=splitBlock$5);}}}
(U16[pos$3>>1]=U16[pos$3>>1]&-65505|(((location$2>>>14)&65535)&2047)<<5);
(U16[(pos$3+6)>>1]=U16[(pos$3+6)>>1]&-65533|((location$2&65535)&16383)<<2);
{const r=(pos$3+16);return r;}}}}}
if((S32[(pos$3+12)>>2]===head$4)){return 0;}
(pos$3=S32[(pos$3+12)>>2]);}}
}
function f_PutMemBlockHeader(block$0,prev$1,next$2,size$3){let header$4;
header$4=block$0;
(U8[header$4]=U8[header$4]&-2|(0&1)<<0);
(U16[header$4>>1]=U16[header$4>>1]&-65505|(0&2047)<<5);
(U16[(header$4+2)>>1]=41891);
(U32[(header$4+4)>>2]=U32[(header$4+4)>>2]&-262144|(size$3&262143)<<0);
(U16[(header$4+6)>>1]=U16[(header$4+6)>>1]&-65533|(0&16383)<<2);
(S32[(header$4+8)>>2]=prev$1);
(S32[(header$4+12)>>2]=next$2);
}
function f_HostFrame(newKeys$0,heldKeys$1){
(U16[131097]=(newKeys$0&65535));
(U16[131096]=(heldKeys$1&65535));
(U16[131098]=(newKeys$0&65535));
if((U32[65808]===0)){F[S32[65538]]();}
if((S32[65540]!==0)){F[S32[65540]]();}
f_CopyBufferedValuesToGpuRegs();
f_ProcessDma3Requests();
{const r=U32[65808];return r;}
}
function f_ProcessDma3Requests(){const fp=SP-=16;let bytesTransferred$0,_src$1,_dest$2,_size$3,_dest$4,_size$5,_src$8,_dest$9,_size$10,_dest$11,_size$12;
if(U8[263236]){SP=fp+16;return;}
(bytesTransferred$0=0);
while((S32[(Math.imul(U8[264776],12)+263244)>>2]!==0)){{(bytesTransferred$0=((bytesTransferred$0+U16[(Math.imul(U8[264776],12)+263248)>>1]|0)&65535));
if((bytesTransferred$0>40960)){SP=fp+16;return;}
if((U8[4102]>224)){SP=fp+16;return;}
switch((U8[(Math.imul(U8[264776],12)+263251)]&7)){case 1:
if((U8[(Math.imul(U8[264776],12)+263251)]>>>3&1)){f_RlFastUncomp(S32[(Math.imul(U8[264776],12)+263240)>>2],S32[(Math.imul(U8[264776],12)+263244)>>2],(U8[(Math.imul(U8[264776],12)+263250)]&255),U16[(Math.imul(U8[264776],12)+263248)>>1]);}else {{_src$1=S32[(Math.imul(U8[264776],12)+263240)>>2];
_dest$2=S32[(Math.imul(U8[264776],12)+263244)>>2];
_size$3=U16[(Math.imul(U8[264776],12)+263248)>>1];
while(true){{if((_size$3<=4096)){{do{{do{{H.HostDma(3,_src$1,_dest$2,((2214592512|(_size$3/4>>>0))>>>0));}}while(false);}}while(false);
break;}}
do{{do{{H.HostDma(3,_src$1,_dest$2,(-2080373760));}}while(false);}}while(false);
(_src$1=(_src$1+4096|0));
(_dest$2=(_dest$2+4096|0));
(_size$3=(_size$3-4096>>>0));}}}}
break;
case 2:
{_dest$4=S32[(Math.imul(U8[264776],12)+263244)>>2];
_size$5=U16[(Math.imul(U8[264776],12)+263248)>>1];
while(true){{if((_size$5<=4096)){{do{{{U32[fp>>2]=U32[(Math.imul(U8[264776],12)+263240)>>2];
do{{H.HostDma(3,fp,_dest$4,((2231369728|(_size$5/4>>>0))>>>0));}}while(false);}}}while(false);
break;}}
do{{{U32[(fp+4)>>2]=U32[(Math.imul(U8[264776],12)+263240)>>2];
do{{H.HostDma(3,(fp+4),_dest$4,(-2063596544));}}while(false);}}}while(false);
(_dest$4=(_dest$4+4096|0));
(_size$5=(_size$5-4096>>>0));}}}
break;
case 3:
if((U8[(Math.imul(U8[264776],12)+263251)]>>>3&1)){f_RlFastUncomp(S32[(Math.imul(U8[264776],12)+263240)>>2],S32[(Math.imul(U8[264776],12)+263244)>>2],(U8[(Math.imul(U8[264776],12)+263250)]&255),U16[(Math.imul(U8[264776],12)+263248)>>1]);}else {{_src$8=S32[(Math.imul(U8[264776],12)+263240)>>2];
_dest$9=S32[(Math.imul(U8[264776],12)+263244)>>2];
_size$10=U16[(Math.imul(U8[264776],12)+263248)>>1];
while(true){{if((_size$10<=4096)){{do{{do{{H.HostDma(3,_src$8,_dest$9,((2147483648|(_size$10/2>>>0))>>>0));}}while(false);}}while(false);
break;}}
do{{do{{H.HostDma(3,_src$8,_dest$9,(-2147481600));}}while(false);}}while(false);
(_src$8=(_src$8+4096|0));
(_dest$9=(_dest$9+4096|0));
(_size$10=(_size$10-4096>>>0));}}}}
break;
case 4:
{_dest$11=S32[(Math.imul(U8[264776],12)+263244)>>2];
_size$12=U16[(Math.imul(U8[264776],12)+263248)>>1];
while(true){{if((_size$12<=4096)){{do{{{U16[(fp+8)>>1]=(U32[(Math.imul(U8[264776],12)+263240)>>2]&65535);
do{{H.HostDma(3,(fp+8),_dest$11,((2164260864|(_size$12/2>>>0))>>>0));}}while(false);}}}while(false);
break;}}
do{{{U16[(fp+12)>>1]=(U32[(Math.imul(U8[264776],12)+263240)>>2]&65535);
do{{H.HostDma(3,(fp+12),_dest$11,(-2130704384));}}while(false);}}}while(false);
(_dest$11=(_dest$11+4096|0));
(_size$12=(_size$12-4096>>>0));}}}
break;}
(S32[(Math.imul(U8[264776],12)+263240)>>2]=0);
(S32[(Math.imul(U8[264776],12)+263244)>>2]=0);
(U16[(Math.imul(U8[264776],12)+263248)>>1]=0);
(U8[(Math.imul(U8[264776],12)+263251)]=U8[(Math.imul(U8[264776],12)+263251)]&-8|(0&7)<<0);
(U32[(Math.imul(U8[264776],12)+263240)>>2]=0);
(U8[(Math.imul(U8[264776],12)+263251)]=U8[(Math.imul(U8[264776],12)+263251)]&-9|(0&1)<<3);
(U8[264776]=(((U8[264776]+1|0)&127)&255));}}
SP=fp+16;
}
function f_RlFastUncomp(src$0,dst$1,frame$2,size$3){let uncompSize$4;
uncompSize$4=f_GetRlFastUncompSize(src$0);
if(!(size$3===uncompSize$4)){{return;}}
H.RlFastUncompUnsafe(src$0,frame$2,dst$1);
}
function f_GetRlFastUncompSize(src$0){
{const r=(Math.imul((U8[src$0]+1|0),32)&65535);return r;}
}
function f_CopyBufferedValuesToGpuRegs(){let i$0,regOffset$1;
if(!(U8[264780])){{(i$0=0);
for(;(i$0<96);(i$0=(i$0+1|0))){{regOffset$1=U8[(i$0+264784)];
if((regOffset$1===255)){return;}
f_CopyBufferedValueToGpuReg_16(regOffset$1);
(U8[(i$0+264784)]=255);}}}}
}
function f_CopyBufferedValueToGpuReg_16(regOffset$0){
if((regOffset$0===4)){{(U16[2050]=((U16[2050]&(-25))&65535));
(U16[2050]=((U16[2050]|U16[132442])&65535));}}else {{(U16[((4096+regOffset$0|0)|0)>>1]=U16[(regOffset$0+264880)>>1]);}}
}
function f_HostScreen(screen$0,seed$1){
f_InitGpuRegManager();
f_InitHeap(264976,115968);
f_SeedRng(seed$1);
(U32[65808]=0);
(U8[263228]=0);
(S32[65540]=0);
if((screen$0>=2)){f_StartCredits_1((screen$0-2>>>0));}else {f_SetMainCallback2((((screen$0===0)?1:2)|0));}
}
function f_CB2_InitTitleScreenFrlg(){const fp=SP-=12;
switch(U8[263228]){default:
(U8[263228]=0);
case 0:
f_SetVBlankCallback(0);
f_StartTimer1();
f_InitHeap(264976,115968);
f_ResetTasks();
f_ResetSpriteData();
f_FreeAllSpritePalettes();
f_ResetPaletteFade();
f_ResetGpuRegs_4();
do{{{U16[fp>>1]=0;
do{{H.HostDma(3,fp,65536,(-2130657280));}}while(false);}}}while(false);
do{{{U32[(fp+4)>>2]=0;
do{{H.HostDma(3,(fp+4),12288,(-2063597312));}}while(false);}}}while(false);
do{{{U16[(fp+8)>>1]=0;
do{{H.HostDma(3,(fp+8),8192,(-2130705920));}}while(false);}}}while(false);
f_ResetBgsAndClearDma3BusyFlags(0);
f_InitBgsFromTemplates(0,2097264,4);
f_SetGpuRegBits(0,4160);
(U8[380944]=255);
break;
case 1:
f_LoadPalette(2097280,0,416);
f_DecompressAndCopyTileDataToVram(0,2097792,0,0,0);
f_DecompressAndCopyTileDataToVram(0,2114176,0,0,1);
f_LoadPalette(2115456,208,32);
f_DecompressAndCopyTileDataToVram(1,2115488,0,0,0);
f_DecompressAndCopyTileDataToVram(1,2120096,0,0,1);
f_LoadPalette(2121376,240,32);
f_DecompressAndCopyTileDataToVram(2,2121408,0,0,0);
f_DecompressAndCopyTileDataToVram(2,2123456,0,0,1);
f_LoadPalette(2121376,224,32);
f_DecompressAndCopyTileDataToVram(3,2124736,0,0,0);
f_DecompressAndCopyTileDataToVram(3,2124864,0,0,1);
f_LoadSpriteGfxAndPals_4();
break;
case 2:
if(!(f_FreeTempTileDataBuffersIfPossible())){{f_BlendPalettes(65535,16,0);
f_CreateTask(3,4);
(U8[380944]=f_CreateTask(4,2));
f_SetVBlankCallback(5);
f_SetMainCallback2(6);
H.m4aSongNumStart(413);}}
SP=fp+12;return;}
(U8[263228]=((U8[263228]+1|0)&255));
SP=fp+12;
}
function f_CB2_TitleScreenRun_4(){
f_RunTasks();
f_AnimateSprites();
f_BuildOamBuffer();
f_UpdatePaletteFade();
}
function f_UpdatePaletteFade(){let result$0;
if(U32[95237]){return 255;}
if(((U8[380970]>>>1&3)===0)){(result$0=f_UpdateNormalPaletteFade_12());}else {if(((U8[380970]>>>1&3)===1)){(result$0=f_UpdateFastPaletteFade_12());}else {if(((U8[380970]>>>1&3)===3)){(result$0=f_UpdateTimeOfDayPaletteFade_12());}else {(result$0=f_UpdateHardwarePaletteFade_12());}}}
(U32[95237]=U32[95238]);
{const r=result$0;return r;}
}
function f_UpdateHardwarePaletteFade_12(){let y$0,$0;
if(!((U8[380967]>>>7&1))){return 0;}
if(((U8[380965]>>>1&63)<(U8[380967]>>>1&63))){{(U8[380965]=U8[380965]&-127|((((U8[380965]>>>1&63)+1|0)&255)&63)<<1);
return 2;}}
(U8[380965]=U8[380965]&-127|(0&63)<<1);
if(!((U8[380969]>>>7&1))){{(U32[95241]=U32[95241]&-1015809|((((U32[95241]>>>15&31)+1|0)>>>0)&31)<<15);
if(((U32[95241]>>>15&31)>(U16[190483]>>>4&31))){{(U8[380970]=U8[380970]&-17|((((U8[380970]>>>4&1)+1|0)&255)&1)<<4);
(U32[95241]=U32[95241]&-1015809|((((U32[95241]>>>15&31)-1|0)>>>0)&31)<<15);}}}}else {{y$0=($0=(U32[95241]>>>15&31),U32[95241]=U32[95241]&-1015809|((($0-1|0)>>>0)&31)<<15,$0);
if(((y$0-1|0)<(U16[190483]>>>4&31))){{(U8[380970]=U8[380970]&-17|((((U8[380970]>>>4&1)+1|0)&255)&1)<<4);
(U32[95241]=U32[95241]&-1015809|((((U32[95241]>>>15&31)+1|0)>>>0)&31)<<15);}}}}
if((U8[380970]>>>4&1)){{if((U8[380970]>>>3&1)){{(U32[95238]=((U32[95238]&4294967040)>>>0));
(U32[95241]=U32[95241]&-1015809|(0&31)<<15);}}
(U8[380970]=U8[380970]&-9|(0&1)<<3);}}
{const r=(((U8[380967]>>>7&1)?1:0)>>>0);return r;}
}
function f_UpdateTimeOfDayPaletteFade_12(){let timePalettes$0,copyPalettes$1,src$2,dst$3,i$4,j$5,src1$6,dst1$7,val$8;
if(!((U8[380967]>>>7&1))){return 0;}
if(f_IsSoftwarePaletteFadeFinishing_12()){{const r=(((U8[380967]>>>7&1)?1:0)&255);return r;}}
(U8[380971]=U8[380971]&-9|((((U8[380971]>>>3&1)^1)&255)&1)<<3);
if(!((U8[380971]>>>3&1))){return 2;}
if(((U8[380965]>>>1&63)<(U8[380967]>>>1&63))){{(U8[380965]=U8[380965]&-127|((((U8[380965]>>>1&63)+1|0)&255)&63)<<1);
return 2;}}
(U8[380965]=U8[380965]&-127|(0&63)<<1);
(timePalettes$0=((U32[95238]&8191)>>>0));
j$5=65536;
(i$4=0);
for(;(i$4<16);((i$4=(i$4+1>>>0)),(j$5=(j$5<<1>>>0)))){{if(!!(((U32[95238]&j$5)>>>0)&&!((f_GetSpritePaletteTagByPaletteNum((i$4&255))&32768)))){(timePalettes$0=((timePalettes$0|j$5)>>>0));}}}
(src$2=380976);
(dst$3=382000);
f_TimeMixPalettes(timePalettes$0,src$2,dst$3,S32[95239],S32[95240],((U16[190482]&511)&65535));
if((copyPalettes$1=(~timePalettes$0>>>0))){{src1$6=src$2;
dst1$7=dst$3;
while(copyPalettes$1){{if(((copyPalettes$1&1)>>>0)){do{{H.CpuFastSet(src1$6,dst1$7,8);}}while(false);}
(copyPalettes$1=(copyPalettes$1>>>1));
(src1$6=(src1$6+32|0));
(dst1$7=(dst1$7+32|0));}}}}
f_BlendPalettesFine(U32[95238],dst$3,dst$3,(U32[95241]>>>15&31),((U16[190484]&32767)>>>0));
if(!!(!!((U8[380969]>>>7&1)&&((U32[95241]>>>15&31)===0))||!!(!((U8[380969]>>>7&1))&&((U32[95241]>>>15&31)===(U16[190483]>>>4&31))))){{(U32[95238]=0);
(U8[380971]=U8[380971]&-5|(1&1)<<2);}}else {{if(!((U8[380969]>>>7&1))){{(val$8=(((U32[95241]>>>15&31)+(U8[380971]>>>4&15)|0)<<24>>24));
if((val$8>(U16[190483]>>>4&31))){(val$8=((U16[190483]>>>4&31)<<24>>24));}
(U32[95241]=U32[95241]&-1015809|((val$8>>>0)&31)<<15);}}else {{(val$8=(((U32[95241]>>>15&31)-(U8[380971]>>>4&15)|0)<<24>>24));
if((val$8<0)){(val$8=0);}
(U32[95241]=U32[95241]&-1015809|((val$8>>>0)&31)<<15);}}}}
return 1;
}
function f_BlendPalettesFine(palettes$0,src$1,dst$2,coeff$3,color$4){let newR$5,newG$6,newB$7,srcEnd$8,srcColor$9,r$10,g$11,b$12,$0;
if(!palettes$0){return;}
(coeff$3=(Math.imul(coeff$3,2)>>>0));
(newR$5=(((color$4<<27>>>0)>>>27)|0));
(newG$6=(((color$4<<22>>>0)>>>27)|0));
(newB$7=(((color$4<<17>>>0)>>>27)|0));
do{{if(((palettes$0&1)>>>0)){{srcEnd$8=(src$1+32);
while((src$1!==srcEnd$8)){{srcColor$9=U16[src$1>>1];
r$10=(((srcColor$9<<27>>>0)>>>27)|0);
g$11=(((srcColor$9<<22>>>0)>>>27)|0);
b$12=(((srcColor$9<<16>>>0)>>>26)|0);
(U16[($0=dst$2,dst$2=($0+2|0),$0)>>1]=(((((r$10+(Math.imul((newR$5-r$10|0),(coeff$3|0))>>5)|0)<<0)|((g$11+(Math.imul((newG$6-g$11|0),(coeff$3|0))>>5)|0)<<5))|((b$12+(Math.imul((newB$7-(b$12&31)|0),(coeff$3|0))>>5)|0)<<10))&65535));
(src$1=(src$1+2|0));}}}}else {{(src$1=(src$1+32|0));
(dst$2=(dst$2+32|0));}}
(palettes$0=(palettes$0>>>1));}}while(palettes$0);
}
function f_TimeMixPalettes(palettes$0,src$1,dst$2,blend0$3,blend1$4,weight0$5){let r0$6,g0$7,b0$8,r1$9,g1$10,b1$11,defR$12,defG$13,defB$14,altR$15,altG$16,altB$17,color0$18,coeff0$19,color1$20,coeff1$21,tint0$22,tint1$23,defaultColor$24,srcEnd$25,altBlendColor$26,srcColor$27,r$28,g$29,b$30,r2$31,g2$32,b2$33,$0,$1,$2,$3;
defaultColor$24=16287;
if(!palettes$0){return;}
(color0$18=((U32[blend0$3>>2]&16777215)>>>0));
(tint0$22=(U8[(blend0$3+3)]&1));
(coeff0$19=((tint0$22?16:Math.imul((U8[(blend0$3+3)]>>>1&31),2))>>>0));
(color1$20=((U32[blend1$4>>2]&16777215)>>>0));
(tint1$23=(U8[(blend1$4+3)]&1));
(coeff1$21=((tint1$23?16:Math.imul((U8[(blend1$4+3)]>>>1&31),2))>>>0));
if(tint0$22){{(r0$6=(((color0$18<<24>>>0)>>>24)|0));
(g0$7=(((color0$18<<16>>>0)>>>24)|0));
(b0$8=(((color0$18<<8>>>0)>>>24)|0));}}else {{(r0$6=(((color0$18<<27>>>0)>>>27)|0));
(g0$7=(((color0$18<<22>>>0)>>>27)|0));
(b0$8=(((color0$18<<17>>>0)>>>27)|0));}}
if(tint1$23){{(r1$9=(((color1$20<<24>>>0)>>>24)|0));
(g1$10=(((color1$20<<16>>>0)>>>24)|0));
(b1$11=(((color1$20<<8>>>0)>>>24)|0));}}else {{(r1$9=(((color1$20<<27>>>0)>>>27)|0));
(g1$10=(((color1$20<<22>>>0)>>>27)|0));
(b1$11=(((color1$20<<17>>>0)>>>27)|0));}}
(defR$12=(((defaultColor$24<<27>>>0)>>>27)|0));
(defG$13=(((defaultColor$24<<22>>>0)>>>27)|0));
(defB$14=(((defaultColor$24<<17>>>0)>>>27)|0));
do{{if(((palettes$0&1)>>>0)){{srcEnd$25=(src$1+32);
altBlendColor$26=($2=U16[($1=src$1,src$1=($1+2|0),$1)>>1],U16[($0=dst$2,dst$2=($0+2|0),$0)>>1]=$2,$2);
if((altBlendColor$26>>>15)){{(altR$15=(((altBlendColor$26<<27>>>0)>>>27)|0));
(altG$16=(((altBlendColor$26<<22>>>0)>>>27)|0));
(altB$17=(((altBlendColor$26<<17>>>0)>>>27)|0));}}else {{(altBlendColor$26=0);}}
while((src$1!==srcEnd$25)){{srcColor$27=U16[src$1>>1];
r$28=(((srcColor$27<<27>>>0)>>>27)|0);
g$29=(((srcColor$27<<22>>>0)>>>27)|0);
b$30=(((srcColor$27<<17>>>0)>>>27)|0);
if((srcColor$27>>>15)){{if(altBlendColor$26){{(r2$31=(r$28+(Math.imul((altR$15-r$28|0),(coeff1$21|0))>>5)|0));
(g2$32=(g$29+(Math.imul((altG$16-g$29|0),(coeff1$21|0))>>5)|0));
(b2$33=(b$30+(Math.imul((altB$17-b$30|0),(coeff1$21|0))>>5)|0));
(r$28=(r$28+(Math.imul((altR$15-r$28|0),(coeff0$19|0))>>5)|0));
(g$29=(g$29+(Math.imul((altG$16-g$29|0),(coeff0$19|0))>>5)|0));
(b$30=(b$30+(Math.imul((altB$17-b$30|0),(coeff0$19|0))>>5)|0));}}else {{(r2$31=(r$28+(Math.imul((defR$12-r$28|0),(coeff1$21|0))>>5)|0));
(g2$32=(g$29+(Math.imul((defG$13-g$29|0),(coeff1$21|0))>>5)|0));
(b2$33=(b$30+(Math.imul((defB$14-b$30|0),(coeff1$21|0))>>5)|0));
(r$28=(r$28+(Math.imul((defR$12-r$28|0),(coeff0$19|0))>>5)|0));
(g$29=(g$29+(Math.imul((defG$13-g$29|0),(coeff0$19|0))>>5)|0));
(b$30=(b$30+(Math.imul((defB$14-b$30|0),(coeff0$19|0))>>5)|0));}}}}else {{if(!tint1$23){{(r2$31=(r$28+(Math.imul((r1$9-r$28|0),(coeff1$21|0))>>5)|0));
(g2$32=(g$29+(Math.imul((g1$10-g$29|0),(coeff1$21|0))>>5)|0));
(b2$33=(b$30+(Math.imul((b1$11-b$30|0),(coeff1$21|0))>>5)|0));}}else {{(r2$31=((Math.imul(r1$9,r$28)&65535)>>8));
(g2$32=((Math.imul(g1$10,g$29)&65535)>>8));
(b2$33=((Math.imul(b1$11,b$30)&65535)>>8));
if((r2$31>31)){(r2$31=31);}
if((g2$32>31)){(g2$32=31);}
if((b2$33>31)){(b2$33=31);}}}
if(!tint0$22){{(r$28=(r$28+(Math.imul((r0$6-r$28|0),(coeff0$19|0))>>5)|0));
(g$29=(g$29+(Math.imul((g0$7-g$29|0),(coeff0$19|0))>>5)|0));
(b$30=(b$30+(Math.imul((b0$8-b$30|0),(coeff0$19|0))>>5)|0));}}else {{(r$28=((Math.imul(r0$6,r$28)&65535)>>8));
(g$29=((Math.imul(g0$7,g$29)&65535)>>8));
(b$30=((Math.imul(b0$8,b$30)&65535)>>8));
if((r$28>31)){(r$28=31);}
if((g$29>31)){(g$29=31);}
if((b$30>31)){(b$30=31);}}}}}
(r$28=(r2$31+(Math.imul((r$28-r2$31|0),weight0$5)>>8)|0));
(g$29=(g2$32+(Math.imul((g$29-g2$32|0),weight0$5)>>8)|0));
(b$30=(b2$33+(Math.imul((b$30-b2$33|0),weight0$5)>>8)|0));
(U16[($3=dst$2,dst$2=($3+2|0),$3)>>1]=((((b$30<<10)|(g$29<<5))|r$28)&65535));
(src$1=(src$1+2|0));}}}}else {{(src$1=(src$1+32|0));
(dst$2=(dst$2+32|0));}}
(palettes$0=(palettes$0>>>1));}}while(palettes$0);
}
function f_GetSpritePaletteTagByPaletteNum(paletteNum$0){
{const r=U16[((paletteNum$0<<1)+383024)>>1];return r;}
}
function f_IsSoftwarePaletteFadeFinishing_12(){
if((U8[380971]>>>2&1)){{if(((U16[190485]>>>5&31)===4)){{(U8[380967]=U8[380967]&-129|(0&1)<<7);
(U8[380971]=U8[380971]&-5|(0&1)<<2);
(U16[190485]=U16[190485]&-993|(0&31)<<5);
(U8[380971]=U8[380971]&-9|(0&1)<<3);}}else {{(U16[190485]=U16[190485]&-993|((((U16[190485]>>>5&31)+1|0)&65535)&31)<<5);}}
return 1;}}else {{return 0;}}
}
function f_UpdateFastPaletteFade_12(){const fp=SP-=8;let i$0,paletteOffsetStart$1,paletteOffsetEnd$2,r0$3,g0$4,b0$5,r$6,g$7,b$8,unfaded$9,faded$10,data$11,unfaded$12,faded$13,data$14;
if(!((U8[380967]>>>7&1))){SP=fp+8;return 0;}
if(f_IsSoftwarePaletteFadeFinishing_12()){{const r=(((U8[380967]>>>7&1)?1:0)>>>0);SP=fp+8;return r;}}
if((U8[380971]>>>3&1)){{(paletteOffsetStart$1=256);
(paletteOffsetEnd$2=512);}}else {{(paletteOffsetStart$1=0);
(paletteOffsetEnd$2=256);}}
switch((U8[380967]>>>1&63)){case 0:
(i$0=paletteOffsetStart$1);
for(;(i$0<paletteOffsetEnd$2);(i$0=(i$0+1>>>0))){{(unfaded$9=((i$0<<1)+380976));
(r0$3=((U8[unfaded$9]&31)<<24>>24));
(g0$4=((U16[unfaded$9>>1]>>>5&31)<<24>>24));
(b0$5=((U8[(unfaded$9+1)]>>>2&31)<<24>>24));
(faded$10=((i$0<<1)+382000));
(r$6=(((U8[faded$10]&31)-2|0)<<24>>24));
(g$7=(((U16[faded$10>>1]>>>5&31)-2|0)<<24>>24));
(b$8=(((U8[(faded$10+1)]>>>2&31)-2|0)<<24>>24));
if((r$6<r0$3)){(r$6=r0$3);}
if((g$7<g0$4)){(g$7=g0$4);}
if((b$8<b0$5)){(b$8=b0$5);}
(U16[((i$0<<1)+382000)>>1]=(((r$6|(g$7<<5))|(b$8<<10))&65535));}}
break;
case 1:
(i$0=paletteOffsetStart$1);
for(;(i$0<paletteOffsetEnd$2);(i$0=(i$0+1>>>0))){{data$11=((i$0<<1)+382000);
(r$6=(((U8[data$11]&31)+2|0)<<24>>24));
(g$7=(((U16[data$11>>1]>>>5&31)+2|0)<<24>>24));
(b$8=(((U8[(data$11+1)]>>>2&31)+2|0)<<24>>24));
if((r$6>31)){(r$6=31);}
if((g$7>31)){(g$7=31);}
if((b$8>31)){(b$8=31);}
(U16[((i$0<<1)+382000)>>1]=(((r$6|(g$7<<5))|(b$8<<10))&65535));}}
break;
case 2:
(i$0=paletteOffsetStart$1);
for(;(i$0<paletteOffsetEnd$2);(i$0=(i$0+1>>>0))){{(unfaded$12=((i$0<<1)+380976));
(r0$3=((U8[unfaded$12]&31)<<24>>24));
(g0$4=((U16[unfaded$12>>1]>>>5&31)<<24>>24));
(b0$5=((U8[(unfaded$12+1)]>>>2&31)<<24>>24));
(faded$13=((i$0<<1)+382000));
(r$6=(((U8[faded$13]&31)+2|0)<<24>>24));
(g$7=(((U16[faded$13>>1]>>>5&31)+2|0)<<24>>24));
(b$8=(((U8[(faded$13+1)]>>>2&31)+2|0)<<24>>24));
if((r$6>r0$3)){(r$6=r0$3);}
if((g$7>g0$4)){(g$7=g0$4);}
if((b$8>b0$5)){(b$8=b0$5);}
(U16[((i$0<<1)+382000)>>1]=(((r$6|(g$7<<5))|(b$8<<10))&65535));}}
break;
case 3:
(i$0=paletteOffsetStart$1);
for(;(i$0<paletteOffsetEnd$2);(i$0=(i$0+1>>>0))){{data$14=((i$0<<1)+382000);
(r$6=(((U8[data$14]&31)-2|0)<<24>>24));
(g$7=(((U16[data$14>>1]>>>5&31)-2|0)<<24>>24));
(b$8=(((U8[(data$14+1)]>>>2&31)-2|0)<<24>>24));
if((r$6<0)){(r$6=0);}
if((g$7<0)){(g$7=0);}
if((b$8<0)){(b$8=0);}
(U16[((i$0<<1)+382000)>>1]=(((r$6|(g$7<<5))|(b$8<<10))&65535));}}}
(U8[380971]=U8[380971]&-9|((((U8[380971]>>>3&1)^1)&255)&1)<<3);
if((U8[380971]>>>3&1)){{const r=(((U8[380967]>>>7&1)?1:0)>>>0);SP=fp+8;return r;}}
if((((U32[95241]>>>15&31)-(U8[380971]>>>4&15)|0)<0)){(U32[95241]=U32[95241]&-1015809|(0&31)<<15);}else {(U32[95241]=U32[95241]&-1015809|((((U32[95241]>>>15&31)-(U8[380971]>>>4&15)|0)>>>0)&31)<<15);}
if(((U32[95241]>>>15&31)===0)){{switch((U8[380967]>>>1&63)){case 0:
case 2:
do{{do{{H.CpuSet(380976,382000,67109120);}}while(false);}}while(false);
break;
case 1:
do{{{U32[fp>>2]=4294967295;
do{{H.CpuSet(fp,382000,83886336);}}while(false);}}}while(false);
break;
case 3:
do{{{U32[(fp+4)>>2]=0;
do{{H.CpuSet((fp+4),382000,83886336);}}while(false);}}}while(false);
break;}
(U8[380970]=U8[380970]&-7|(0&3)<<1);
(U8[380971]=U8[380971]&-5|(1&1)<<2);}}
{const r=(((U8[380967]>>>7&1)?1:0)>>>0);SP=fp+8;return r;}
SP=fp+8;
}
function f_UpdateNormalPaletteFade_12(){
if(!((U8[380967]>>>7&1))){return 0;}
if(f_IsSoftwarePaletteFadeFinishing_12()){{const r=(((U8[380967]>>>7&1)?1:0)>>>0);return r;}}
if((U8[380972]&1)){{const r=f_UpdateNormalPaletteFade_Simultaneous_12();return r;}}else {{const r=f_UpdateNormalPaletteFade_Alternate_12();return r;}}
}
function f_UpdateNormalPaletteFade_Alternate_12(){let paletteOffset$0,selectedPalettes$1,val$2;
if(!((U8[380971]>>>3&1))){{if(((U8[380965]>>>1&63)<(U8[380967]>>>1&63))){{(U8[380965]=U8[380965]&-127|((((U8[380965]>>>1&63)+1|0)&255)&63)<<1);
return 2;}}
(U8[380965]=U8[380965]&-127|(0&63)<<1);}}
(paletteOffset$0=0);
if(!((U8[380971]>>>3&1))){{(selectedPalettes$1=U32[95238]);}}else {{(selectedPalettes$1=(U32[95238]>>>16));
(paletteOffset$0=256);}}
while(selectedPalettes$1){{if(((selectedPalettes$1&1)>>>0)){f_BlendPalette(paletteOffset$0,16,(U32[95241]>>>15&31),((U16[190484]&32767)>>>0));}
(selectedPalettes$1=(selectedPalettes$1>>>1));
(paletteOffset$0=((paletteOffset$0+16|0)&65535));}}
(U8[380971]=U8[380971]&-9|((((U8[380971]>>>3&1)^1)&255)&1)<<3);
if(!((U8[380971]>>>3&1))){{if(((U32[95241]>>>15&31)===(U16[190483]>>>4&31))){{(U32[95238]=0);
(U8[380971]=U8[380971]&-5|(1&1)<<2);}}else {{if(!((U8[380969]>>>7&1))){{(val$2=((U32[95241]>>>15&31)<<24>>24));
(val$2=((val$2+(U8[380971]>>>4&15)|0)<<24>>24));
if((val$2>(U16[190483]>>>4&31))){(val$2=((U16[190483]>>>4&31)<<24>>24));}
(U32[95241]=U32[95241]&-1015809|((val$2>>>0)&31)<<15);}}else {{(val$2=((U32[95241]>>>15&31)<<24>>24));
(val$2=((val$2-(U8[380971]>>>4&15)|0)<<24>>24));
if((val$2<(U16[190483]>>>4&31))){(val$2=((U16[190483]>>>4&31)<<24>>24));}
(U32[95241]=U32[95241]&-1015809|((val$2>>>0)&31)<<15);}}}}}}
return 1;
}
function f_BlendPalette(palOffset$0,numEntries$1,coeff$2,blendColor$3){const fp=SP-=4;let i$4,data2$5,index$6,data1$7,r$8,g$9,b$10;U32[fp>>2]=blendColor$3;
data2$5=fp;
if(!(((palOffset$0+numEntries$1|0)>>>0)<=512)){{SP=fp+4;return;}}
(i$4=0);
for(;(i$4<numEntries$1);(i$4=((i$4+1|0)&65535))){{index$6=((i$4+palOffset$0|0)&65535);
data1$7=((index$6<<1)+380976);
r$8=((U8[data1$7]&31)<<24>>24);
g$9=((U16[data1$7>>1]>>>5&31)<<24>>24);
b$10=((U8[(data1$7+1)]>>>2&31)<<24>>24);
(U16[((index$6<<1)+382000)>>1]=((((r$8+(Math.imul(((U8[data2$5]&31)-r$8|0),coeff$2)>>4)|0)|((g$9+(Math.imul(((U16[data2$5>>1]>>>5&31)-g$9|0),coeff$2)>>4)|0)<<5))|((b$10+(Math.imul(((U8[(data2$5+1)]>>>2&31)-b$10|0),coeff$2)>>4)|0)<<10))&65535));}}
SP=fp+4;
}
function f_UpdateNormalPaletteFade_Simultaneous_12(){let paletteOffset$0,selectedPalettes$1,val$2;
(U8[380971]=U8[380971]&-9|((((U8[380971]>>>3&1)^1)&255)&1)<<3);
if(!((U8[380971]>>>3&1))){return 2;}
if(((U8[380965]>>>1&63)<(U8[380967]>>>1&63))){{(U8[380965]=U8[380965]&-127|((((U8[380965]>>>1&63)+1|0)&255)&63)<<1);
return 2;}}
(U8[380965]=U8[380965]&-127|(0&63)<<1);
(paletteOffset$0=0);
(selectedPalettes$1=U32[95238]);
while(selectedPalettes$1){{if(((selectedPalettes$1&1)>>>0)){{f_BlendPalette(paletteOffset$0,16,(U32[95241]>>>15&31),((U16[190484]&32767)>>>0));}}
(selectedPalettes$1=(selectedPalettes$1>>>1));
(paletteOffset$0=((paletteOffset$0+16|0)&65535));}}
if(((U32[95241]>>>15&31)===(U16[190483]>>>4&31))){{(U32[95238]=0);
(U8[380971]=U8[380971]&-5|(1&1)<<2);
(U8[380972]=U8[380972]&-2|(0&1)<<0);}}else {{if(!((U8[380969]>>>7&1))){{(val$2=((U32[95241]>>>15&31)<<24>>24));
(val$2=((val$2+(U8[380971]>>>4&15)|0)<<24>>24));
if((val$2>(U16[190483]>>>4&31))){(val$2=((U16[190483]>>>4&31)<<24>>24));}
(U32[95241]=U32[95241]&-1015809|((val$2>>>0)&31)<<15);}}else {{(val$2=((U32[95241]>>>15&31)<<24>>24));
(val$2=((val$2-(U8[380971]>>>4&15)|0)<<24>>24));
if((val$2<(U16[190483]>>>4&31))){(val$2=((U16[190483]>>>4&31)<<24>>24));}
(U32[95241]=U32[95241]&-1015809|((val$2>>>0)&31)<<15);}}}}
return 1;
}
function f_BuildOamBuffer(){const fp=SP-=324;let oamLoadDisabled$0,i$1,toSort$4,skippedSpritesN$6,matrices$7,index$8,sprite$9,y$10,shape$11,base$12,$0,$1;
toSort$4=0;
skippedSpritesN$6=0;
matrices$7=0;
(i$1=0);
for(;(i$1<64);(i$1=(i$1+1>>>0))){{index$8=U8[(i$1+383056)];
sprite$9=(Math.imul(index$8,72)+383120);
if(!!(!((U8[(sprite$9+62)]&1))||(U8[(sprite$9+62)]>>>2&1))){{(U8[((fp+256)+($0=skippedSpritesN$6,skippedSpritesN$6=($0+1>>>0),$0))]=(index$8&255));
continue;}}
if(((U8[(sprite$9+1)]&3)&1)){(matrices$7=((matrices$7|((1<<(U8[(sprite$9+3)]>>>1&31))>>>0))>>>0));}
if((U8[(sprite$9+62)]>>>1&1)){{(U16[(sprite$9+2)>>1]=U16[(sprite$9+2)>>1]&-512|(((((S16[(sprite$9+32)>>1]+S16[(sprite$9+36)>>1]|0)+S8[(sprite$9+40)]|0)+S16[193900]|0)&65535)&511)<<0);
(U8[sprite$9]=U8[sprite$9]&-256|(((((S16[(sprite$9+34)>>1]+S16[(sprite$9+38)>>1]|0)+S8[(sprite$9+41)]|0)+S16[193902]|0)&255)&255)<<0);}}else {{(U16[(sprite$9+2)>>1]=U16[(sprite$9+2)>>1]&-512|((((S16[(sprite$9+32)>>1]+S16[(sprite$9+36)>>1]|0)+S8[(sprite$9+40)]|0)&65535)&511)<<0);
(U8[sprite$9]=U8[sprite$9]&-256|((((S16[(sprite$9+34)>>1]+S16[(sprite$9+38)>>1]|0)+S8[(sprite$9+41)]|0)&255)&255)<<0);}}
(y$10=(U8[sprite$9]&255));
if((y$10>=160)){{(y$10=(y$10-256|0));}}else {if(!!(((U8[(sprite$9+1)]&3)===3)&&((U8[(sprite$9+3)]>>>6&3)===3))){{shape$11=(U8[(sprite$9+1)]>>>6&3);
if(!!((shape$11===0)||(shape$11===2))){{if((y$10>128)){(y$10=(y$10-256|0));}}}}}}
(U32[(fp+(($1=toSort$4,toSort$4=($1+1|0),$1)<<2))>>2]=(((((((U8[(sprite$9+5)]>>>2&3)<<30)|(U8[(sprite$9+67)]<<22))|(((159-y$10|0)&511)<<13))>>>0)|(index$8<<0>>>0))>>>0));}}
f_SortSprites_10(fp,toSort$4);
(i$1=0);
for(;(i$1<(toSort$4>>>0));(i$1=(i$1+1>>>0))){(U8[(i$1+383056)]=(((U32[(fp+(i$1<<2))>>2]&255)>>>0)&255));}
(i$1=0);
for(;(i$1<skippedSpritesN$6);(i$1=(i$1+1>>>0))){(U8[(((toSort$4>>>0)+i$1>>>0)+383056)]=U8[((fp+256)+i$1)]);}
(oamLoadDisabled$0=(U8[263229]&1));
(U8[263229]=U8[263229]&-2|(1&1)<<0);
((i$1=0),(U8[(fp+320)]=0));
for(;(i$1<(toSort$4>>>0));(i$1=(i$1+1>>>0))){{if(f_AddSpriteToOamBuffer((Math.imul(((U32[(fp+(i$1<<2))>>2]&255)>>>0),72)+383120),(fp+320))){break;}}}
(i$1=U8[(fp+320)]);
for(;(i$1<U8[387808]);(i$1=(i$1+1>>>0))){copy(((i$1<<3)+262204),2126144,8);}
(U8[387808]=U8[(fp+320)]);
(i$1=0);
for(;(matrices$7!==0);((i$1=(i$1+1>>>0)),(matrices$7=(matrices$7>>>1)))){{if(((matrices$7&1)>>>0)){{base$12=(Math.imul(4,i$1)>>>0);
(U16[(((base$12+0>>>0)<<3)+262210)>>1]=(S16[((i$1<<3)+387812)>>1]&65535));
(U16[(((base$12+1>>>0)<<3)+262210)>>1]=(S16[((i$1<<3)+387814)>>1]&65535));
(U16[(((base$12+2>>>0)<<3)+262210)>>1]=(S16[((i$1<<3)+387816)>>1]&65535));
(U16[(((base$12+3>>>0)<<3)+262210)>>1]=(S16[((i$1<<3)+387818)>>1]&65535));}}}}
(U8[263229]=U8[263229]&-2|((oamLoadDisabled$0&255)&1)<<0);
(U8[388068]=1);
SP=fp+324;
}
function f_AddSpriteToOamBuffer(sprite$0,oamIndex$1){
if(!!(!(S32[(sprite$0+24)>>2])||((U8[(sprite$0+66)]>>>6&3)===0))){{const r=(f_AddToOamBuffer_10(oamIndex$1,sprite$0,(U8[(sprite$0+62)]>>>3&1))&255);return r;}}else {{const r=f_AddSubspritesToOamBuffer(sprite$0,oamIndex$1);return r;}}
}
function f_AddSubspritesToOamBuffer(sprite$0,oamIndex$1){const fp=SP-=8;let subspriteTable$2,oam$3,tileNum$4,baseX$5,baseY$6,subspriteCount$7,hFlip$8,vFlip$9,i$10,x$11,y$12,width$13,right$14,height$15,bottom$16;
if((U8[oamIndex$1]>=U8[388072])){SP=fp+8;return 1;}
(subspriteTable$2=(S32[(sprite$0+24)>>2]+((U8[(sprite$0+66)]&63)<<3)));
(oam$3=sprite$0);
if(!!(!subspriteTable$2||!(S32[(subspriteTable$2+4)>>2]))){{{const r=(f_AddToOamBuffer_10(oamIndex$1,oam$3,(U8[(sprite$0+62)]>>>3&1))&255);SP=fp+8;return r;}}}else {{(tileNum$4=((U16[(oam$3+4)>>1]&1023)&65535));
(subspriteCount$7=U8[subspriteTable$2]);
(hFlip$8=((((U8[(oam$3+3)]>>>1&31)>>3)&1)&255));
(vFlip$9=((((U8[(oam$3+3)]>>>1&31)>>4)&1)&255));
(baseX$5=(((U16[(oam$3+2)>>1]&511)-S8[(sprite$0+40)]|0)&65535));
(baseY$6=(((U8[oam$3]&255)-S8[(sprite$0+41)]|0)&65535));
i$10=0;
for(;(i$10<subspriteCount$7);(i$10=(i$10+1>>>0))){{if((U8[oamIndex$1]>=U8[388072])){SP=fp+8;return 1;}
(x$11=(S8[(S32[(subspriteTable$2+4)>>2]+(i$10<<2))]&65535));
(y$12=(S8[((S32[(subspriteTable$2+4)>>2]+(i$10<<2))+1)]&65535));
if(hFlip$8){{width$13=S8[((((U8[((S32[(subspriteTable$2+4)>>2]+(i$10<<2))+2)]&3)<<3)+2126152)+((U8[((S32[(subspriteTable$2+4)>>2]+(i$10<<2))+2)]>>>2&3)<<1))];
right$14=(x$11<<16>>16);
(right$14=((right$14+width$13|0)<<16>>16));
(x$11=(right$14&65535));
(x$11=(((~x$11)+1|0)&65535));}}
if(vFlip$9){{height$15=S8[(((((U8[((S32[(subspriteTable$2+4)>>2]+(i$10<<2))+2)]&3)<<3)+2126152)+((U8[((S32[(subspriteTable$2+4)>>2]+(i$10<<2))+2)]>>>2&3)<<1))+1)];
bottom$16=(y$12<<16>>16);
(bottom$16=((bottom$16+height$15|0)<<16>>16));
(y$12=(bottom$16&65535));
(y$12=(((~y$12)+1|0)&65535));}}
copy(fp+0,oam$3,8);
(U8[(fp+1)]=U8[(fp+1)]&-193|((U8[((S32[(subspriteTable$2+4)>>2]+(i$10<<2))+2)]&3)&3)<<6);
(U8[(fp+3)]=U8[(fp+3)]&-193|((U8[((S32[(subspriteTable$2+4)>>2]+(i$10<<2))+2)]>>>2&3)&3)<<6);
(U16[(fp+2)>>1]=U16[(fp+2)>>1]&-512|((((baseX$5<<16>>16)+(x$11<<16>>16)|0)&65535)&511)<<0);
(U8[fp]=U8[fp]&-256|(((baseY$6+y$12|0)&255)&255)<<0);
(U16[(fp+4)>>1]=U16[(fp+4)>>1]&-1024|(((tileNum$4+(U16[((S32[(subspriteTable$2+4)>>2]+(i$10<<2))+2)>>1]>>>4&1023)|0)&65535)&1023)<<0);
if(((U8[(sprite$0+66)]>>>6&3)<2)){(U8[(fp+5)]=U8[(fp+5)]&-13|((U8[((S32[(subspriteTable$2+4)>>2]+(i$10<<2))+3)]>>>6&3)&3)<<2);}
if(f_AddToOamBuffer_10(oamIndex$1,fp,(U8[(sprite$0+62)]>>>3&1))){SP=fp+8;return 1;}}}}}
SP=fp+8;return 0;
SP=fp+8;
}
function f_AddToOamBuffer_10(oamIndex$0,oam$1,copyToObjWin$2){
if((U8[oamIndex$0]>=U8[388072])){return 1;}
copy(((U8[oamIndex$0]<<3)+262204),oam$1,8);
(U8[oamIndex$0]=((U8[oamIndex$0]+1|0)&255));
if(copyToObjWin$2){{if((U8[oamIndex$0]>=U8[388072])){return 1;}
copy(((U8[oamIndex$0]<<3)+262204),oam$1,8);
(U8[((U8[oamIndex$0]<<3)+262205)]=U8[((U8[oamIndex$0]<<3)+262205)]&-13|(2&3)<<2);
(U8[oamIndex$0]=((U8[oamIndex$0]+1|0)&255));}}
return 0;
}
function f_SortSprites_10(spritePriorities$0,n$1){
f_InsertionSort_10(spritePriorities$0,n$1);
}
function f_InsertionSort_10(spritePriorities$0,n$1){let i$2,x$3,j$4;
i$2=1;
while((i$2<n$1)){{x$3=U32[(spritePriorities$0+(i$2<<2))>>2];
j$4=(i$2-1|0);
while(!!((j$4>=0)&&(U32[(spritePriorities$0+(j$4<<2))>>2]>x$3))){{(U32[(spritePriorities$0+((j$4+1|0)<<2))>>2]=U32[(spritePriorities$0+(j$4<<2))>>2]);
(j$4=(j$4-1|0));}}
(U32[(spritePriorities$0+((j$4+1|0)<<2))>>2]=x$3);
(i$2=(i$2+1|0));}}
}
function f_AnimateSprites(){let i$0,sprite$1;
(i$0=0);
for(;(i$0<64);(i$0=(i$0+1>>>0))){{sprite$1=(Math.imul(i$0,72)+383120);
if((U8[(sprite$1+62)]&1)){{F[S32[(sprite$1+28)>>2]](sprite$1);
if((U8[(sprite$1+62)]&1)){f_AnimateSprite(sprite$1);}}}}}
}
function f_AnimateSprite(sprite$0){
F[S32[(((U8[(sprite$0+63)]>>>2&1)<<2)+2126176)>>2]](sprite$0);
if(!(U8[388076])){F[S32[(((U8[(sprite$0+63)]>>>3&1)<<2)+2126184)>>2]](sprite$0);}
}
function f_BeginAffineAnim(sprite$0){const fp=SP-=8;let matrixNum$2;
if(!!(((U8[(sprite$0+1)]&3)&1)&&(S16[S32[S32[(sprite$0+16)>>2]>>2]>>1]!==32767))){{matrixNum$2=f_GetSpriteMatrixNum(sprite$0);
f_AffineAnimStateRestartAnim(matrixNum$2);
f_GetAffineAnimFrame(matrixNum$2,sprite$0,fp);
(U8[(sprite$0+63)]=U8[(sprite$0+63)]&-9|(0&1)<<3);
(U8[(sprite$0+63)]=U8[(sprite$0+63)]&-33|(0&1)<<5);
f_ApplyAffineAnimFrame(matrixNum$2,fp);
(U8[(Math.imul(matrixNum$2,10)+388082)]=U8[(fp+5)]);
if((U8[(sprite$0+63)]>>>7&1)){f_UpdateSpriteMatrixAnchorPos_10(sprite$0,S16[((sprite$0+46)+12)>>1],S16[((sprite$0+46)+14)>>1]);}}}
SP=fp+8;
}
function f_UpdateSpriteMatrixAnchorPos_10(sprite$0,x$1,y$2){let dimension$3,var1$4,var2$5,matrixNum$6;
matrixNum$6=(U8[(sprite$0+3)]>>>1&31);
if((x$1!==2048)){{(dimension$3=S32[((((U8[(sprite$0+1)]>>>6&3)<<5)+2126192)+((U8[(sprite$0+3)]>>>6&3)<<3))>>2]);
(var1$4=(dimension$3<<8));
(var2$5=((dimension$3<<16)/S16[((matrixNum$6<<3)+387812)>>1]|0));
(S16[(sprite$0+36)>>1]=(f_GetAnchorCoord_10(var1$4,var2$5,x$1)<<16>>16));}}
if((y$2!==2048)){{(dimension$3=S32[(((((U8[(sprite$0+1)]>>>6&3)<<5)+2126192)+((U8[(sprite$0+3)]>>>6&3)<<3))+4)>>2]);
(var1$4=(dimension$3<<8));
(var2$5=((dimension$3<<16)/S16[((matrixNum$6<<3)+387818)>>1]|0));
(S16[(sprite$0+38)>>1]=(f_GetAnchorCoord_10(var1$4,var2$5,y$2)<<16>>16));}}
}
function f_GetAnchorCoord_10(a0$0,a1$1,coord$2){let subResult$3,var1$4;
(subResult$3=(a1$1-a0$0|0));
if((subResult$3<0)){(var1$4=((-subResult$3|0)>>9));}else {(var1$4=(-(subResult$3>>9)|0));}
{const r=(((coord$2>>>0)-(((Math.imul(coord$2,a1$1)>>>0)/(a0$0>>>0)>>>0)+(var1$4>>>0)>>>0)>>>0)|0);return r;}
}
function f_ApplyAffineAnimFrame(matrixNum$0,frameCmd$1){const fp=SP-=8;
zero(fp+0,6);
if(U8[(frameCmd$1+5)]){{(U8[(frameCmd$1+5)]=((U8[(frameCmd$1+5)]-1|0)&255));
f_ApplyAffineAnimFrameRelativeAndUpdateMatrix(matrixNum$0,frameCmd$1);}}else {{f_ApplyAffineAnimFrameAbsolute(matrixNum$0,frameCmd$1);
f_ApplyAffineAnimFrameRelativeAndUpdateMatrix(matrixNum$0,fp);}}
SP=fp+8;
}
function f_ApplyAffineAnimFrameAbsolute(matrixNum$0,frameCmd$1){
(S16[(Math.imul(matrixNum$0,10)+388084)>>1]=S16[frameCmd$1>>1]);
(S16[(Math.imul(matrixNum$0,10)+388086)>>1]=S16[(frameCmd$1+2)>>1]);
(U16[(Math.imul(matrixNum$0,10)+388088)>>1]=((U8[(frameCmd$1+4)]<<8)&65535));
}
function f_ApplyAffineAnimFrameRelativeAndUpdateMatrix(matrixNum$0,frameCmd$1){const fp=SP-=16;let $0,$1;
($0=Math.imul(matrixNum$0,10),S16[($0+388084)>>1]=((S16[($0+388084)>>1]+S16[frameCmd$1>>1]|0)<<16>>16));
($1=Math.imul(matrixNum$0,10),S16[($1+388086)>>1]=((S16[($1+388086)>>1]+S16[(frameCmd$1+2)>>1]|0)<<16>>16));
(U16[(Math.imul(matrixNum$0,10)+388088)>>1]=(((U16[(Math.imul(matrixNum$0,10)+388088)>>1]+(U8[(frameCmd$1+4)]<<8)|0)&(-256))&65535));
(S16[fp>>1]=f_ConvertScaleParam(S16[(Math.imul(matrixNum$0,10)+388084)>>1]));
(S16[(fp+2)>>1]=f_ConvertScaleParam(S16[(Math.imul(matrixNum$0,10)+388086)>>1]));
(U16[(fp+4)>>1]=U16[(Math.imul(matrixNum$0,10)+388088)>>1]);
H.ObjAffineSet(fp,(fp+8),1,2);
f_CopyOamMatrix(matrixNum$0,(fp+8));
SP=fp+16;
}
function f_CopyOamMatrix(destMatrixIndex$0,srcMatrix$1){
(S16[((destMatrixIndex$0<<3)+387812)>>1]=S16[srcMatrix$1>>1]);
(S16[((destMatrixIndex$0<<3)+387814)>>1]=S16[(srcMatrix$1+2)>>1]);
(S16[((destMatrixIndex$0<<3)+387816)>>1]=S16[(srcMatrix$1+4)>>1]);
(S16[((destMatrixIndex$0<<3)+387818)>>1]=S16[(srcMatrix$1+6)>>1]);
}
function f_ConvertScaleParam(scale$0){let val$1;
val$1=65536;
{const r=(((scale$0!==0)?(val$1/scale$0|0):0)<<16>>16);return r;}
}
function f_GetAffineAnimFrame(matrixNum$0,sprite$1,frameCmd$2){
(S16[frameCmd$2>>1]=S16[(S32[(S32[(sprite$1+16)>>2]+(U8[(Math.imul(matrixNum$0,10)+388080)]<<2))>>2]+Math.imul(U8[(Math.imul(matrixNum$0,10)+388081)],6))>>1]);
(S16[(frameCmd$2+2)>>1]=S16[((S32[(S32[(sprite$1+16)>>2]+(U8[(Math.imul(matrixNum$0,10)+388080)]<<2))>>2]+Math.imul(U8[(Math.imul(matrixNum$0,10)+388081)],6))+2)>>1]);
(U8[(frameCmd$2+4)]=U8[((S32[(S32[(sprite$1+16)>>2]+(U8[(Math.imul(matrixNum$0,10)+388080)]<<2))>>2]+Math.imul(U8[(Math.imul(matrixNum$0,10)+388081)],6))+4)]);
(U8[(frameCmd$2+5)]=U8[((S32[(S32[(sprite$1+16)>>2]+(U8[(Math.imul(matrixNum$0,10)+388080)]<<2))>>2]+Math.imul(U8[(Math.imul(matrixNum$0,10)+388081)],6))+5)]);
}
function f_AffineAnimStateRestartAnim(matrixNum$0){
(U8[(Math.imul(matrixNum$0,10)+388081)]=0);
(U8[(Math.imul(matrixNum$0,10)+388082)]=0);
(U8[(Math.imul(matrixNum$0,10)+388083)]=0);
}
function f_GetSpriteMatrixNum(sprite$0){let matrixNum$1;
matrixNum$1=0;
if(((U8[(sprite$0+1)]&3)&1)){(matrixNum$1=(U8[(sprite$0+3)]>>>1&31));}
{const r=matrixNum$1;return r;}
}
function f_ContinueAffineAnim(sprite$0){let matrixNum$1,type$2,funcIndex$3,$0;
if(((U8[(sprite$0+1)]&3)&1)){{matrixNum$1=f_GetSpriteMatrixNum(sprite$0);
if(U8[(Math.imul(matrixNum$1,10)+388082)]){{f_AffineAnimDelay(matrixNum$1,sprite$0);}}else {if((U8[(sprite$0+44)]>>>7&1)){{return;}}else {{($0=Math.imul(matrixNum$1,10),U8[($0+388081)]=((U8[($0+388081)]+1|0)&255));
(type$2=S16[(S32[(S32[(sprite$0+16)>>2]+(U8[(Math.imul(matrixNum$1,10)+388080)]<<2))>>2]+Math.imul(U8[(Math.imul(matrixNum$1,10)+388081)],6))>>1]);
(funcIndex$3=3);
if((type$2>=32765)){(funcIndex$3=((type$2-32765|0)<<16>>16));}
F[S32[((funcIndex$3<<2)+2126288)>>2]](matrixNum$1,sprite$0);}}}
if((U8[(sprite$0+63)]>>>7&1)){f_UpdateSpriteMatrixAnchorPos_10(sprite$0,S16[((sprite$0+46)+12)>>1],S16[((sprite$0+46)+14)>>1]);}}}
}
function f_AffineAnimCmd_frame(matrixNum$0,sprite$1){const fp=SP-=8;
f_GetAffineAnimFrame(matrixNum$0,sprite$1,fp);
f_ApplyAffineAnimFrame(matrixNum$0,fp);
(U8[(Math.imul(matrixNum$0,10)+388082)]=U8[(fp+5)]);
SP=fp+8;
}
function f_AffineAnimCmd_end(matrixNum$0,sprite$1){const fp=SP-=8;let $0;
zero(fp+0,6);
(U8[(sprite$1+63)]=U8[(sprite$1+63)]&-33|(1&1)<<5);
($0=Math.imul(matrixNum$0,10),U8[($0+388081)]=((U8[($0+388081)]-1|0)&255));
f_ApplyAffineAnimFrameRelativeAndUpdateMatrix(matrixNum$0,fp);
SP=fp+8;
}
function f_AffineAnimCmd_jump(matrixNum$0,sprite$1){const fp=SP-=8;
(U8[(Math.imul(matrixNum$0,10)+388081)]=(U16[((S32[(S32[(sprite$1+16)>>2]+(U8[(Math.imul(matrixNum$0,10)+388080)]<<2))>>2]+Math.imul(U8[(Math.imul(matrixNum$0,10)+388081)],6))+2)>>1]&255));
f_GetAffineAnimFrame(matrixNum$0,sprite$1,fp);
f_ApplyAffineAnimFrame(matrixNum$0,fp);
(U8[(Math.imul(matrixNum$0,10)+388082)]=U8[(fp+5)]);
SP=fp+8;
}
function f_AffineAnimCmd_loop(matrixNum$0,sprite$1){
if(U8[(Math.imul(matrixNum$0,10)+388083)]){f_ContinueAffineAnimLoop(matrixNum$0,sprite$1);}else {f_BeginAffineAnimLoop(matrixNum$0,sprite$1);}
}
function f_BeginAffineAnimLoop(matrixNum$0,sprite$1){
(U8[(Math.imul(matrixNum$0,10)+388083)]=(S16[((S32[(S32[(sprite$1+16)>>2]+(U8[(Math.imul(matrixNum$0,10)+388080)]<<2))>>2]+Math.imul(U8[(Math.imul(matrixNum$0,10)+388081)],6))+2)>>1]&255));
f_JumpToTopOfAffineAnimLoop(matrixNum$0,sprite$1);
f_ContinueAffineAnim(sprite$1);
}
function f_JumpToTopOfAffineAnimLoop(matrixNum$0,sprite$1){let $0,$1,$2;
if(U8[(Math.imul(matrixNum$0,10)+388083)]){{($0=Math.imul(matrixNum$0,10),U8[($0+388081)]=((U8[($0+388081)]-1|0)&255));
while((S16[(S32[(S32[(sprite$1+16)>>2]+(U8[(Math.imul(matrixNum$0,10)+388080)]<<2))>>2]+Math.imul((U8[(Math.imul(matrixNum$0,10)+388081)]-1|0),6))>>1]!==32765)){{if((U8[(Math.imul(matrixNum$0,10)+388081)]===0)){break;}
($1=Math.imul(matrixNum$0,10),U8[($1+388081)]=((U8[($1+388081)]-1|0)&255));}}
($2=Math.imul(matrixNum$0,10),U8[($2+388081)]=((U8[($2+388081)]-1|0)&255));}}
}
function f_ContinueAffineAnimLoop(matrixNum$0,sprite$1){let $0;
($0=Math.imul(matrixNum$0,10),U8[($0+388083)]=((U8[($0+388083)]-1|0)&255));
f_JumpToTopOfAffineAnimLoop(matrixNum$0,sprite$1);
f_ContinueAffineAnim(sprite$1);
}
function f_AffineAnimDelay(matrixNum$0,sprite$1){const fp=SP-=8;
if(!(f_DecrementAffineAnimDelayCounter(sprite$1,matrixNum$0))){{f_GetAffineAnimFrame(matrixNum$0,sprite$1,fp);
f_ApplyAffineAnimFrameRelativeAndUpdateMatrix(matrixNum$0,fp);}}
SP=fp+8;
}
function f_DecrementAffineAnimDelayCounter(sprite$0,matrixNum$1){let $0;
if(!((U8[(sprite$0+44)]>>>7&1))){($0=Math.imul(matrixNum$1,10),U8[($0+388082)]=((U8[($0+388082)]-1|0)&255));}
{const r=(U8[(sprite$0+44)]>>>7&1);return r;}
}
function f_BeginAnim(sprite$0){let imageValue$1,duration$2,hFlip$3,vFlip$4;
(U8[(sprite$0+43)]=0);
(U8[(sprite$0+63)]=U8[(sprite$0+63)]&-17|(0&1)<<4);
(U8[(sprite$0+45)]=0);
(imageValue$1=((U16[(S32[(S32[(sprite$0+8)>>2]+(U8[(sprite$0+42)]<<2))>>2]+(U8[(sprite$0+43)]<<2))>>1]&65535)<<16>>16));
if((imageValue$1!==(-1))){{(U8[(sprite$0+63)]=U8[(sprite$0+63)]&-5|(0&1)<<2);
(duration$2=(U8[((S32[(S32[(sprite$0+8)>>2]+(U8[(sprite$0+42)]<<2))>>2]+(U8[(sprite$0+43)]<<2))+2)]&63));
(hFlip$3=(U8[((S32[(S32[(sprite$0+8)>>2]+(U8[(sprite$0+42)]<<2))>>2]+(U8[(sprite$0+43)]<<2))+2)]>>>6&1));
(vFlip$4=(U8[((S32[(S32[(sprite$0+8)>>2]+(U8[(sprite$0+42)]<<2))>>2]+(U8[(sprite$0+43)]<<2))+2)]>>>7&1));
if(duration$2){(duration$2=((duration$2-1|0)&255));}
(U8[(sprite$0+44)]=U8[(sprite$0+44)]&-64|(duration$2&63)<<0);
if(!(((U8[(sprite$0+1)]&3)&1))){f_SetSpriteOamFlipBits(sprite$0,hFlip$3,vFlip$4);}
if((U8[(sprite$0+63)]>>>6&1)){{(U16[(sprite$0+4)>>1]=U16[(sprite$0+4)>>1]&-1024|((((U16[(sprite$0+64)>>1]&1023)+imageValue$1|0)&65535)&1023)<<0);}}else {{f_RequestSpriteFrameImageCopy((imageValue$1&65535),((U16[(sprite$0+4)>>1]&1023)&65535),S32[(sprite$0+12)>>2],(U8[(sprite$0+65)]>>>2&1));}}}}
}
function f_RequestSpriteFrameImageCopy(index$0,tileNum$1,images$2,compressedFast$3){
if((U8[388400]<64)){{if(compressedFast$3){{if(!(U8[(images$2+6)])){{(S32[((U8[388400]<<4)+388404)>>2]=S32[(images$2+(index$0<<3))>>2]);
(U16[((U8[388400]<<4)+388414)>>1]=0);
(U16[((U8[388400]<<4)+388412)>>1]=U16[((images$2+(index$0<<3))+4)>>1]);}}else {{(S32[((U8[388400]<<4)+388404)>>2]=S32[images$2>>2]);
(U16[((U8[388400]<<4)+388414)>>1]=index$0);
(U16[((U8[388400]<<4)+388412)>>1]=U16[(images$2+4)>>1]);}}}}else {{if(!(U8[(images$2+6)])){{(S32[((U8[388400]<<4)+388404)>>2]=S32[(images$2+(index$0<<3))>>2]);
(U16[((U8[388400]<<4)+388412)>>1]=U16[((images$2+(index$0<<3))+4)>>1]);}}else {{(S32[((U8[388400]<<4)+388404)>>2]=(S32[images$2>>2]+Math.imul(U16[(images$2+4)>>1],index$0)));
(U16[((U8[388400]<<4)+388412)>>1]=U16[(images$2+4)>>1]);}}}}
(S32[((U8[388400]<<4)+388408)>>2]=(Math.imul(32,tileNum$1)+131072));
(U8[((U8[388400]<<4)+388416)]=compressedFast$3);
(U8[388400]=((U8[388400]+1|0)&255));}}
}
function f_SetSpriteOamFlipBits(sprite$0,hFlip$1,vFlip$2){
(U8[(sprite$0+3)]=U8[(sprite$0+3)]&-63|((((U8[(sprite$0+3)]>>>1&31)&7)&255)&31)<<1);
(U8[(sprite$0+3)]=U8[(sprite$0+3)]&-63|((((U8[(sprite$0+3)]>>>1&31)|(((hFlip$1^(U8[(sprite$0+63)]&1))&1)<<3))&255)&31)<<1);
(U8[(sprite$0+3)]=U8[(sprite$0+3)]&-63|((((U8[(sprite$0+3)]>>>1&31)|(((vFlip$2^(U8[(sprite$0+63)]>>>1&1))&1)<<4))&255)&31)<<1);
}
function f_ContinueAnim(sprite$0){let hFlip$1,vFlip$2,type$3,funcIndex$4;
if((U8[(sprite$0+44)]&63)){{f_DecrementAnimDelayCounter(sprite$0);
(hFlip$1=(U8[((S32[(S32[(sprite$0+8)>>2]+(U8[(sprite$0+42)]<<2))>>2]+(U8[(sprite$0+43)]<<2))+2)]>>>6&1));
(vFlip$2=(U8[((S32[(S32[(sprite$0+8)>>2]+(U8[(sprite$0+42)]<<2))>>2]+(U8[(sprite$0+43)]<<2))+2)]>>>7&1));
if(!(((U8[(sprite$0+1)]&3)&1))){f_SetSpriteOamFlipBits(sprite$0,hFlip$1,vFlip$2);}}}else {if(!((U8[(sprite$0+44)]>>>6&1))){{(U8[(sprite$0+43)]=((U8[(sprite$0+43)]+1|0)&255));
(type$3=S16[(S32[(S32[(sprite$0+8)>>2]+(U8[(sprite$0+42)]<<2))>>2]+(U8[(sprite$0+43)]<<2))>>1]);
(funcIndex$4=3);
if((type$3<0)){(funcIndex$4=((type$3+3|0)<<16>>16));}
F[S32[((funcIndex$4<<2)+2126304)>>2]](sprite$0);}}}
}
function f_AnimCmd_frame(sprite$0){let imageValue$1,duration$2,hFlip$3,vFlip$4;
(imageValue$1=((U16[(S32[(S32[(sprite$0+8)>>2]+(U8[(sprite$0+42)]<<2))>>2]+(U8[(sprite$0+43)]<<2))>>1]&65535)<<16>>16));
(duration$2=(U8[((S32[(S32[(sprite$0+8)>>2]+(U8[(sprite$0+42)]<<2))>>2]+(U8[(sprite$0+43)]<<2))+2)]&63));
(hFlip$3=(U8[((S32[(S32[(sprite$0+8)>>2]+(U8[(sprite$0+42)]<<2))>>2]+(U8[(sprite$0+43)]<<2))+2)]>>>6&1));
(vFlip$4=(U8[((S32[(S32[(sprite$0+8)>>2]+(U8[(sprite$0+42)]<<2))>>2]+(U8[(sprite$0+43)]<<2))+2)]>>>7&1));
if(duration$2){(duration$2=((duration$2-1|0)&255));}
(U8[(sprite$0+44)]=U8[(sprite$0+44)]&-64|(duration$2&63)<<0);
if(!(((U8[(sprite$0+1)]&3)&1))){f_SetSpriteOamFlipBits(sprite$0,hFlip$3,vFlip$4);}
if((U8[(sprite$0+63)]>>>6&1)){{(U16[(sprite$0+4)>>1]=U16[(sprite$0+4)>>1]&-1024|((((U16[(sprite$0+64)>>1]&1023)+imageValue$1|0)&65535)&1023)<<0);}}else {{f_RequestSpriteFrameImageCopy((imageValue$1&65535),((U16[(sprite$0+4)>>1]&1023)&65535),S32[(sprite$0+12)>>2],(U8[(sprite$0+65)]>>>2&1));}}
}
function f_AnimCmd_end(sprite$0){
(U8[(sprite$0+43)]=((U8[(sprite$0+43)]-1|0)&255));
(U8[(sprite$0+63)]=U8[(sprite$0+63)]&-17|(1&1)<<4);
}
function f_AnimCmd_jump(sprite$0){let imageValue$1,duration$2,hFlip$3,vFlip$4;
(U8[(sprite$0+43)]=(U8[((S32[(S32[(sprite$0+8)>>2]+(U8[(sprite$0+42)]<<2))>>2]+(U8[(sprite$0+43)]<<2))+2)]&63));
(imageValue$1=((U16[(S32[(S32[(sprite$0+8)>>2]+(U8[(sprite$0+42)]<<2))>>2]+(U8[(sprite$0+43)]<<2))>>1]&65535)<<16>>16));
(duration$2=(U8[((S32[(S32[(sprite$0+8)>>2]+(U8[(sprite$0+42)]<<2))>>2]+(U8[(sprite$0+43)]<<2))+2)]&63));
(hFlip$3=(U8[((S32[(S32[(sprite$0+8)>>2]+(U8[(sprite$0+42)]<<2))>>2]+(U8[(sprite$0+43)]<<2))+2)]>>>6&1));
(vFlip$4=(U8[((S32[(S32[(sprite$0+8)>>2]+(U8[(sprite$0+42)]<<2))>>2]+(U8[(sprite$0+43)]<<2))+2)]>>>7&1));
if(duration$2){(duration$2=((duration$2-1|0)&255));}
(U8[(sprite$0+44)]=U8[(sprite$0+44)]&-64|(duration$2&63)<<0);
if(!(((U8[(sprite$0+1)]&3)&1))){f_SetSpriteOamFlipBits(sprite$0,hFlip$3,vFlip$4);}
if((U8[(sprite$0+63)]>>>6&1)){{(U16[(sprite$0+4)>>1]=U16[(sprite$0+4)>>1]&-1024|((((U16[(sprite$0+64)>>1]&1023)+imageValue$1|0)&65535)&1023)<<0);}}else {{f_RequestSpriteFrameImageCopy((imageValue$1&65535),((U16[(sprite$0+4)>>1]&1023)&65535),S32[(sprite$0+12)>>2],(U8[(sprite$0+65)]>>>2&1));}}
}
function f_AnimCmd_loop(sprite$0){
if(U8[(sprite$0+45)]){f_ContinueAnimLoop(sprite$0);}else {f_BeginAnimLoop(sprite$0);}
}
function f_BeginAnimLoop(sprite$0){
(U8[(sprite$0+45)]=(U8[((S32[(S32[(sprite$0+8)>>2]+(U8[(sprite$0+42)]<<2))>>2]+(U8[(sprite$0+43)]<<2))+2)]&63));
f_JumpToTopOfAnimLoop(sprite$0);
f_ContinueAnim(sprite$0);
}
function f_JumpToTopOfAnimLoop(sprite$0){
if(U8[(sprite$0+45)]){{(U8[(sprite$0+43)]=((U8[(sprite$0+43)]-1|0)&255));
while((S16[(S32[(S32[(sprite$0+8)>>2]+(U8[(sprite$0+42)]<<2))>>2]+((U8[(sprite$0+43)]-1|0)<<2))>>1]!==(-3))){{if((U8[(sprite$0+43)]===0)){break;}
(U8[(sprite$0+43)]=((U8[(sprite$0+43)]-1|0)&255));}}
(U8[(sprite$0+43)]=((U8[(sprite$0+43)]-1|0)&255));}}
}
function f_ContinueAnimLoop(sprite$0){
(U8[(sprite$0+45)]=((U8[(sprite$0+45)]-1|0)&255));
f_JumpToTopOfAnimLoop(sprite$0);
f_ContinueAnim(sprite$0);
}
function f_DecrementAnimDelayCounter(sprite$0){
if(!((U8[(sprite$0+44)]>>>6&1))){(U8[(sprite$0+44)]=U8[(sprite$0+44)]&-64|((((U8[(sprite$0+44)]&63)-1|0)&255)&63)<<0);}
}
function f_RunTasks(){let taskId$0;
taskId$0=f_FindFirstActiveTask_11();
if((taskId$0!==16)){{do{{F[S32[(Math.imul(taskId$0,40)+389428)>>2]](taskId$0);
(taskId$0=U8[(Math.imul(taskId$0,40)+389434)]);}}while((taskId$0!==255));}}
}
function f_FindFirstActiveTask_11(){let taskId$0;
(taskId$0=0);
for(;(taskId$0<16);(taskId$0=((taskId$0+1|0)&255))){if(!!((U8[(Math.imul(taskId$0,40)+389432)]===1)&&(U8[(Math.imul(taskId$0,40)+389433)]===254))){break;}}
{const r=taskId$0;return r;}
}
function f_VBlankCB_4(){let $0;
f_LoadOam();
f_ProcessSpriteCopyRequests();
f_TransferPlttBuffer();
f_ScanlineEffect_InitHBlankDmaTransfer();
if((U8[380944]!==255)){($0=(Math.imul(U8[380944],40)+389436),S16[$0>>1]=((S16[$0>>1]+1|0)<<16>>16));}
}
function f_ScanlineEffect_InitHBlankDmaTransfer(){
if((U8[390089]===0)){{return;}}else {if((U8[390089]===3)){{(U8[390089]=0);
H.HostDmaStop(0);
(U8[390092]=1);}}else {{H.HostDmaStop(0);
do{{H.HostDma(0,S32[((U8[390088]<<2)+390068)>>2],S32[97519],U32[97520]);}}while(false);
F[S32[97521]]();
(U8[390088]=((U8[390088]^1)&255));}}}
}
function f_TransferPlttBuffer(){let _src$0,_dest$1,_size$2;
if(!((U8[380970]&1))){{{_src$0=382000;
_dest$1=8192;
_size$2=1024;
do{{do{{H.HostDma(3,_src$0,_dest$1,((2147483648|(_size$2/2>>>0))>>>0));}}while(false);}}while(false);}
(U32[95237]=0);
if(!!(((U8[380970]>>>1&3)===2)&&(U8[380967]>>>7&1))){f_UpdateBlendRegisters_12();}}}
}
function f_UpdateBlendRegisters_12(){let bldAlpha$0,tgt1$1,tgt2$2,mode$3;
f_SetGpuReg(80,(U32[95238]&65535));
f_SetGpuReg(84,(U32[95241]>>>15&31));
if(((U32[95238]&65535)&16128)){{bldAlpha$0=f_GetGpuReg(82);
tgt1$1=((bldAlpha$0&31)&255);
tgt2$2=(((bldAlpha$0>>8)&31)&255);
mode$3=(((((U32[95238]&192)>>>0)===128)?2:0)&255);
if(!((U8[380969]>>>7&1))){(mode$3=((mode$3+1|0)&255));}
f_ClearGpuRegBits(0,128);
switch(mode$3){case 0:
f_SetGpuReg(82,((((((tgt2$2=((tgt2$2+1|0)&255))<U16[(S32[0]+626)>>1])?(tgt2$2=((tgt2$2+1|0)&255)):U16[(S32[0]+626)>>1])<<8)|(((tgt1$1=((tgt1$1+1|0)&255))<U16[(S32[0]+624)>>1])?(tgt1$1=((tgt1$1+1|0)&255)):U16[(S32[0]+624)>>1]))&65535));
break;
case 1:
(bldAlpha$0=((((0>=(16-(U32[95241]>>>15&31)|0))?0:(16-(U32[95241]>>>15&31)|0))&31)&65535));
f_SetGpuReg(82,(((((tgt2$2<bldAlpha$0)?tgt2$2:bldAlpha$0)<<8)|((tgt1$1<bldAlpha$0)?tgt1$1:bldAlpha$0))&65535));
break;
case 3:
f_SetGpuReg(82,((((((tgt2$2=((tgt2$2+1|0)&255))<31)?(tgt2$2=((tgt2$2+1|0)&255)):31)<<8)|(((tgt1$1=((tgt1$1+1|0)&255))<31)?(tgt1$1=((tgt1$1+1|0)&255)):31))&65535));
if(!!((U8[380970]>>>4&1)&&((U32[95241]>>>15&31)>=16))){f_SetGpuRegBits(0,128);}
break;}}}
if((U8[380970]>>>4&1)){{(U8[380970]=U8[380970]&-17|(0&1)<<4);
(U8[380970]=U8[380970]&-7|(0&3)<<1);
(U32[95238]=0);
(U32[95241]=U32[95241]&-1015809|(0&31)<<15);
(U8[380967]=U8[380967]&-129|(0&1)<<7);}}
}
function f_ClearGpuRegBits(regOffset$0,mask$1){let regValue$2;
regValue$2=U16[(regOffset$0+264880)>>1];
f_SetGpuReg(regOffset$0,((regValue$2&(~mask$1))&65535));
}
function f_GetGpuReg(regOffset$0){
if((regOffset$0===4)){{const r=U16[2050];return r;}}
if((regOffset$0===6)){{const r=U16[2051];return r;}}
{const r=U16[(regOffset$0+264880)>>1];return r;}
}
function f_SetGpuReg(regOffset$0,value$1){let vcount$2,i$3;
if((regOffset$0<96)){{(U16[(regOffset$0+264880)>>1]=value$1);
(vcount$2=((U16[2051]&255)&65535));
if(!!(!!((vcount$2>=161)&&(vcount$2<=225))||(U16[2048]&128))){{f_CopyBufferedValueToGpuReg_16(regOffset$0);}}else {{(U8[264780]=1);
(i$3=0);
for(;!!((i$3<96)&&(U8[(i$3+264784)]!==255));(i$3=(i$3+1|0))){{if((U8[(i$3+264784)]===regOffset$0)){{(U8[264780]=0);
return;}}}}
(U8[(i$3+264784)]=regOffset$0);
(U8[264780]=0);}}}}
}
function f_ProcessSpriteCopyRequests(){let i$0;
if(U8[388068]){{i$0=0;
while((U8[388400]>0)){{if(!(U8[((i$0<<4)+388416)])){do{{do{{H.CpuSet(S32[((i$0<<4)+388404)>>2],S32[((i$0<<4)+388408)>>2],((0|((U16[((i$0<<4)+388412)>>1]/2|0)&2097151))>>>0));}}while(false);}}while(false);}else {f_RlFastUncomp(S32[((i$0<<4)+388404)>>2],S32[((i$0<<4)+388408)>>2],U16[((i$0<<4)+388414)>>1],U16[((i$0<<4)+388412)>>1]);}
(U8[388400]=((U8[388400]-1|0)&255));
(i$0=((i$0+1|0)&255));}}
(U8[388068]=0);}}
}
function f_LoadOam(){
if(!((U8[263229]&1))){do{{do{{H.CpuSet(262204,12288,67109120);}}while(false);}}while(false);}
}
function f_Task_TitleScreenTimer_4(taskId$0){let data$1;
data$1=(Math.imul(taskId$0,40)+389436);
if((S16[data$1>>1]>=2700)){{(U8[380944]=255);
f_DestroyTask(taskId$0);}}
}
function f_DestroyTask(taskId$0){
if(U8[(Math.imul(taskId$0,40)+389432)]){{(U8[(Math.imul(taskId$0,40)+389432)]=0);
if((U8[(Math.imul(taskId$0,40)+389433)]===254)){{if((U8[(Math.imul(taskId$0,40)+389434)]!==255)){(U8[(Math.imul(U8[(Math.imul(taskId$0,40)+389434)],40)+389433)]=254);}}}else {{if((U8[(Math.imul(taskId$0,40)+389434)]===255)){{(U8[(Math.imul(U8[(Math.imul(taskId$0,40)+389433)],40)+389434)]=255);}}else {{(U8[(Math.imul(U8[(Math.imul(taskId$0,40)+389433)],40)+389434)]=U8[(Math.imul(taskId$0,40)+389434)]);
(U8[(Math.imul(U8[(Math.imul(taskId$0,40)+389434)],40)+389433)]=U8[(Math.imul(taskId$0,40)+389433)]);}}}}}}
}
function f_Task_TitleScreenMain_4(taskId$0){let data$1;
data$1=(Math.imul(taskId$0,40)+389436);
if(!!(!!(!!((U16[131097]&11)&&(S16[data$1>>1]!==3))&&(S16[data$1>>1]!==4))&&(S16[data$1>>1]!==5))){{f_ScheduleStopScanlineEffect_4();
f_LoadMainTitleScreenPalsAndResetBgs_4();
f_SetPalOnOrCreateBlankSprite_4((S16[(data$1+10)>>1]>>>0));
f_SetTitleScreenScene_4(data$1,3);}}else {F[S32[((S16[data$1>>1]<<2)+2126320)>>2]](data$1);}
}
function f_SetTitleScreenScene_Cry_4(data$0){
switch(S16[(data$0+2)>>1]){case 0:
if(!((U8[380967]>>>7&1))){{f_PlayCry_Normal(6,0);
f_DeactivateSlashSprite_4((S16[(data$0+12)>>1]&255));
(S16[(data$0+4)>>1]=0);
(S16[(data$0+2)>>1]=((S16[(data$0+2)>>1]+1|0)<<16>>16));}}
break;
case 1:
if((S16[(data$0+4)>>1]<90)){(S16[(data$0+4)>>1]=((S16[(data$0+4)>>1]+1|0)<<16>>16));}else {if(!(f_IsSlashSpriteDeactivated_4((S16[(data$0+12)>>1]&255)))){{f_BeginNormalPaletteFade(268435455,0,0,16,32767);
f_SignalEndTitleScreenPaletteSomethingTask_4();
H.FadeOutBGM(4);
(S16[(data$0+2)>>1]=((S16[(data$0+2)>>1]+1|0)<<16>>16));}}}
break;
case 2:
if(!((U8[380967]>>>7&1))){{f_SetMainCallback2(25);
f_DestroyTask(f_FindTaskIdByFunc(3));}}
break;}
}
function f_FindTaskIdByFunc(func$0){let i$1;
(i$1=0);
for(;(i$1<16);(i$1=(i$1+1|0))){if(!!((U8[(Math.imul(i$1,40)+389432)]===1)&&(S32[(Math.imul(i$1,40)+389428)>>2]===func$0))){{const r=(i$1&255);return r;}}}
return 255;
}
function f_CB2_InitMainMenu(){
f_Finish_1(1);
}
function f_Finish_1(result$0){
(U32[65808]=result$0);
f_SetMainCallback2(26);
}
function f_CB2_Done_1(){

}
function f_SignalEndTitleScreenPaletteSomethingTask_4(){let taskId$0;
taskId$0=f_FindTaskIdByFunc(27);
(S16[((Math.imul(taskId$0,40)+389436)+30)>>1]=1);
}
function f_Task_TitleScreen_BlinkPressStart_4(taskId$0){let data$1,i$2;
data$1=(Math.imul(taskId$0,40)+389436);
if(!!(S16[(data$1+30)>>1]&&(U8[380967]>>>7&1))){(S16[(data$1+28)>>1]=1);}
if(!!(S16[(data$1+28)>>1]&&!((U8[380967]>>>7&1)))){f_DestroyTask(taskId$0);}else {{if(!(S16[(data$1+2)>>1])){(S16[(data$1+4)>>1]=60);}else {(S16[(data$1+4)>>1]=30);}
(S16[data$1>>1]=((S16[data$1>>1]+1|0)<<16>>16));
if((S16[data$1>>1]>=S16[(data$1+4)>>1])){{(S16[data$1>>1]=0);
(S16[(data$1+2)>>1]=((S16[(data$1+2)>>1]^1)<<16>>16));
if(S16[(data$1+2)>>1]){{(i$2=0);
for(;(i$2<5);(i$2=(i$2+1|0))){{(U16[(((241+i$2|0)<<1)+380976)>>1]=U16[1060694]);
(U16[(((241+i$2|0)<<1)+382000)>>1]=U16[1060694]);}}}}else {{(i$2=0);
for(;(i$2<5);(i$2=(i$2+1|0))){{(U16[(((241+i$2|0)<<1)+380976)>>1]=U16[(((1+i$2|0)<<1)+2121376)>>1]);
(U16[(((241+i$2|0)<<1)+382000)>>1]=U16[(((1+i$2|0)<<1)+2121376)>>1]);}}}}
if(S16[(data$1+28)>>1]){{f_BlendPalettes(32768,(U32[95241]>>>15&31),((U16[190484]&32767)>>>0));}}}}}}
}
function f_BeginNormalPaletteFade(selectedPalettes$0,delay$1,startY$2,targetY$3,blendColor$4){let temp$5;
if((U8[380967]>>>7&1)){{return 0;}}else {{(U8[380971]=U8[380971]&-241|(2&15)<<4);
if((delay$1<0)){{(U8[380971]=U8[380971]&-241|((((U8[380971]>>>4&15)+Math.imul(delay$1,(-1))|0)&255)&15)<<4);
(delay$1=0);}}
(U32[95238]=selectedPalettes$0);
(U8[380965]=U8[380965]&-127|((delay$1&255)&63)<<1);
(U8[380967]=U8[380967]&-127|((delay$1&255)&63)<<1);
(U32[95241]=U32[95241]&-1015809|(startY$2&31)<<15);
(U16[190483]=U16[190483]&-497|(targetY$3&31)<<4);
(U16[190484]=U16[190484]&-32768|((blendColor$4&65535)&32767)<<0);
(U8[380967]=U8[380967]&-129|(1&1)<<7);
(U8[380970]=U8[380970]&-7|(0&3)<<1);
if((startY$2<targetY$3)){(U8[380969]=U8[380969]&-129|(0&1)<<7);}else {(U8[380969]=U8[380969]&-129|(1&1)<<7);}
f_UpdatePaletteFade();
(temp$5=(U8[380970]&1));
(U8[380970]=U8[380970]&-2|(0&1)<<0);
do{{do{{H.CpuSet(382000,8192,67109120);}}while(false);}}while(false);
(U32[95237]=0);
if(!!(((U8[380970]>>>1&3)===2)&&(U8[380967]>>>7&1))){f_UpdateBlendRegisters_12();}
(U8[380970]=U8[380970]&-2|(temp$5&1)<<0);
return 1;}}
}
function f_IsSlashSpriteDeactivated_4(spriteId$0){
if((spriteId$0!==64)){{const r=(((S16[(Math.imul(spriteId$0,72)+383166)>>1]^2)?1:0)>>>0);return r;}}else {return 0;}
}
function f_DeactivateSlashSprite_4(spriteId$0){
if((spriteId$0!==64)){(S16[((Math.imul(spriteId$0,72)+383166)+4)>>1]=1);}
}
function f_PlayCry_Normal(species$0,pan$1){
H.JsCry(species$0,pan$1,0);
}
function f_SetTitleScreenScene_Restart_4(data$0){
switch(S16[(data$0+2)>>1]){case 0:
f_DeactivateSlashSprite_4((S16[(data$0+12)>>1]&255));
(S16[(data$0+2)>>1]=((S16[(data$0+2)>>1]+1|0)<<16>>16));
break;
case 1:
if(!!(!((U8[380967]>>>7&1))&&!(f_IsSlashSpriteDeactivated_4((S16[(data$0+12)>>1]&255))))){{H.FadeOutMapMusic(10);
f_BeginNormalPaletteFade(4294967295,3,0,16,0);
f_SignalEndTitleScreenPaletteSomethingTask_4();
(S16[(data$0+2)>>1]=((S16[(data$0+2)>>1]+1|0)<<16>>16));}}
break;
case 2:
if(!!(H.IsNotWaitingForBGMStop()&&!((U8[380967]>>>7&1)))){{f_DestroyTask(f_FindTaskIdByFunc(27));
(S16[(data$0+4)>>1]=0);
(S16[(data$0+2)>>1]=((S16[(data$0+2)>>1]+1|0)<<16>>16));}}
break;
case 3:
(S16[(data$0+4)>>1]=((S16[(data$0+4)>>1]+1|0)<<16>>16));
if((S16[(data$0+4)>>1]>=20)){{f_DestroyTask(f_FindTaskIdByFunc(27));
(S16[(data$0+2)>>1]=((S16[(data$0+2)>>1]+1|0)<<16>>16));}}
break;
case 4:
f_DestroyTask(f_FindTaskIdByFunc(3));
f_SetMainCallback2(28);
break;}
}
function f_CB2_InitCopyrightScreenAfterTitleScreen(){
f_Finish_1(2);
}
function f_SetTitleScreenScene_Run_4(data$0){
switch(S16[(data$0+2)>>1]){case 0:
f_CreateTask(27,0);
f_CreateTask(29,5);
f_SetGpuRegsForTitleScreenRun_4();
(S16[(data$0+12)>>1]=f_CreateSlashSprite_4());
(S16[(data$0+2)>>1]=((S16[(data$0+2)>>1]+1|0)<<16>>16));
case 1:
if(((U16[131096]&70)===70)){{f_DeactivateSlashSprite_4((S16[(data$0+12)>>1]&255));
f_DestroyTask(f_FindTaskIdByFunc(3));
f_SetMainCallback2(30);}}else {if(!!(((U16[131096]&38)===38)&&(f_CanResetRTC()===1))){{f_DeactivateSlashSprite_4((S16[(data$0+12)>>1]&255));
f_DestroyTask(f_FindTaskIdByFunc(3));
f_SetMainCallback2(31);}}else {if(((U16[131096]&6)===6)){{f_DeactivateSlashSprite_4((S16[(data$0+12)>>1]&255));
f_DestroyTask(f_FindTaskIdByFunc(3));
f_SetMainCallback2(32);}}else {if((U16[131097]&9)){{f_SetTitleScreenScene_4(data$0,5);}}else {{if(!(f_FuncIsActiveTask(4))){{f_SetTitleScreenScene_4(data$0,4);}}}}}}}
break;}
}
function f_FuncIsActiveTask(func$0){let i$1;
(i$1=0);
for(;(i$1<16);(i$1=((i$1+1|0)&255))){if(!!((U8[(Math.imul(i$1,40)+389432)]===1)&&(S32[(Math.imul(i$1,40)+389428)>>2]===func$0))){return 1;}}
return 0;
}
function f_CB2_FadeOutTransitionToBerryFix_4(){
if(!(f_UpdatePaletteFade())){{H.m4aMPlayAllStop();
f_SetMainCallback2(33);}}
}
function f_CB2_InitBerryFixProgram(){
f_Finish_1(1);
}
function f_CB2_FadeOutTransitionToResetRtcScreen_4(){
if(!(f_UpdatePaletteFade())){{H.m4aMPlayAllStop();
f_SetMainCallback2(34);}}
}
function f_CB2_InitResetRtcScreen(){
f_Finish_1(1);
}
function f_CanResetRTC(){
return 0;
}
function f_CB2_FadeOutTransitionToSaveClearScreen_4(){
if(!(f_UpdatePaletteFade())){f_SetMainCallback2(35);}
}
function f_CB2_InitClearSaveDataScreen(){
f_Finish_1(1);
}
function f_CreateSlashSprite_4(){let spriteId$0;
spriteId$0=(f_CreateSpriteUnchecked(2126344,(-32),27,1)&255);
if((spriteId$0!==64)){{(S32[(Math.imul(spriteId$0,72)+383148)>>2]=36);
(S16[((Math.imul(spriteId$0,72)+383166)+2)>>1]=540);}}
{const r=spriteId$0;return r;}
}
function f_SpriteCallback_Slash_4(sprite$0){let $0;
switch(S16[(sprite$0+46)>>1]){case 0:
if(S16[((sprite$0+46)+4)>>1]){{(U8[(sprite$0+62)]=U8[(sprite$0+62)]&-5|(1&1)<<2);
(S16[(sprite$0+46)>>1]=2);}}
($0=(sprite$0+46),S16[($0+2)>>1]=((S16[($0+2)>>1]-1|0)<<16>>16));
if((S16[((sprite$0+46)+2)>>1]===0)){{(U8[(sprite$0+62)]=U8[(sprite$0+62)]&-5|(0&1)<<2);
(S16[(sprite$0+46)>>1]=1);}}
break;
case 1:
(S16[(sprite$0+32)>>1]=((S16[(sprite$0+32)>>1]+9|0)<<16>>16));
if((S16[(sprite$0+32)>>1]===67)){(S16[(sprite$0+34)>>1]=((S16[(sprite$0+34)>>1]-7|0)<<16>>16));}
if((S16[(sprite$0+32)>>1]===148)){(S16[(sprite$0+34)>>1]=((S16[(sprite$0+34)>>1]+7|0)<<16>>16));}
if((S16[(sprite$0+32)>>1]>272)){{(U8[(sprite$0+62)]=U8[(sprite$0+62)]&-5|(1&1)<<2);
if(S16[((sprite$0+46)+4)>>1]){(S16[(sprite$0+46)>>1]=2);}else {{(S16[(sprite$0+32)>>1]=(-32));
(S16[((sprite$0+46)+2)>>1]=540);
(S16[(sprite$0+46)>>1]=0);}}}}
break;
case 2:
break;}
}
function f_SpriteCallbackDummy(sprite$0){

}
function f_CreateSpriteUnchecked(template$0,x$1,y$2,subpriority$3){let i$4,i$5;
i$4=0;
for(;(i$4<64);(i$4=(i$4+1>>>0))){if(!((U8[(Math.imul(i$4,72)+383182)]&1))){{const r=f_CreateSpriteAt(i$4,template$0,x$1,y$2,subpriority$3);return r;}}}
i$5=0;
for(;(i$5<64);(i$5=(i$5+1>>>0))){{if(!!((U8[(Math.imul(i$5,72)+383185)]>>>3&1)&&(S32[(Math.imul(i$5,72)+383188)>>2]!==0))){{F[S32[(Math.imul(i$5,72)+383188)>>2]]((Math.imul(i$5,72)+383120));
{const r=f_CreateSpriteAt(i$5,template$0,x$1,y$2,subpriority$3);return r;}}}}}
return 64;
}
function f_CreateSpriteAt(index$0,template$1,x$2,y$3,subpriority$4){let sprite$5,tileNum$6;
sprite$5=(Math.imul(index$0,72)+383120);
f_ResetSprite(sprite$5);
(U8[(sprite$5+62)]=U8[(sprite$5+62)]&-2|(1&1)<<0);
(U8[(sprite$5+63)]=U8[(sprite$5+63)]&-5|(1&1)<<2);
(U8[(sprite$5+63)]=U8[(sprite$5+63)]&-9|(1&1)<<3);
(U8[(sprite$5+63)]=U8[(sprite$5+63)]&-65|(1&1)<<6);
(U8[(sprite$5+67)]=(subpriority$4&255));
copy(sprite$5,S32[(template$1+4)>>2],8);
(S32[(sprite$5+8)>>2]=(S32[(template$1+8)>>2]?S32[(template$1+8)>>2]:2126384));
(S32[(sprite$5+16)>>2]=(S32[(template$1+16)>>2]?S32[(template$1+16)>>2]:2126388));
(S32[(sprite$5+20)>>2]=template$1);
(S32[(sprite$5+28)>>2]=(S32[(template$1+20)>>2]?S32[(template$1+20)>>2]:37));
(S16[(sprite$5+32)>>1]=x$2);
(S16[(sprite$5+34)>>1]=y$3);
(U8[(sprite$5+65)]=U8[(sprite$5+65)]&-5|((U8[(template$1+24)]&1)&1)<<2);
(U8[(sprite$5+65)]=U8[(sprite$5+65)]&-9|((U8[(template$1+24)]>>>1&1)&1)<<3);
(S32[(sprite$5+68)>>2]=S32[(template$1+28)>>2]);
f_CalcCenterToCornerVec(sprite$5,(U8[(sprite$5+1)]>>>6&3),(U8[(sprite$5+3)]>>>6&3),(U8[(sprite$5+1)]&3));
if((U16[template$1>>1]===65535)){{(S32[(sprite$5+12)>>2]=S32[(template$1+12)>>2]);
(tileNum$6=f_AllocSpriteTiles(((U16[(S32[(sprite$5+12)>>2]+4)>>1]/32|0)&255)));
if((tileNum$6===(-1))){{f_ResetSprite(sprite$5);
return 64;}}
(U16[(sprite$5+4)>>1]=U16[(sprite$5+4)>>1]&-1024|((tileNum$6&65535)&1023)<<0);
(U8[(sprite$5+63)]=U8[(sprite$5+63)]&-65|(0&1)<<6);
(U16[(sprite$5+64)>>1]=U16[(sprite$5+64)>>1]&-1024|(0&1023)<<0);}}else {{(U16[(sprite$5+64)>>1]=U16[(sprite$5+64)>>1]&-1024|(f_GetSpriteTileStartByTag(U16[template$1>>1])&1023)<<0);
f_SetSpriteSheetFrameTileNum(sprite$5);}}
if(((U8[(sprite$5+1)]&3)&1)){f_InitSpriteAffineAnim(sprite$5);}
if((U16[(template$1+2)>>1]!==65535)){(U8[(sprite$5+5)]=U8[(sprite$5+5)]&-241|((f_IndexOfSpritePaletteTag(U16[(template$1+2)>>1])&255)&15)<<4);}
{const r=index$0;return r;}
}
function f_IndexOfSpritePaletteTag(tag$0){let i$1;
(i$1=U8[390096]);
for(;(i$1<16);(i$1=(i$1+1>>>0))){if((U16[((i$1<<1)+383024)>>1]===tag$0)){{const r=i$1;return r;}}}
return 255;
}
function f_InitSpriteAffineAnim(sprite$0){let matrixNum$1;
matrixNum$1=f_AllocOamMatrix();
if((matrixNum$1!==255)){{f_CalcCenterToCornerVec(sprite$0,(U8[(sprite$0+1)]>>>6&3),(U8[(sprite$0+3)]>>>6&3),(U8[(sprite$0+1)]&3));
(U8[(sprite$0+3)]=U8[(sprite$0+3)]&-63|(matrixNum$1&31)<<1);
(U8[(sprite$0+63)]=U8[(sprite$0+63)]&-9|(1&1)<<3);
f_AffineAnimStateReset(matrixNum$1);}}
}
function f_AffineAnimStateReset(matrixNum$0){
(U8[(Math.imul(matrixNum$0,10)+388080)]=0);
(U8[(Math.imul(matrixNum$0,10)+388081)]=0);
(U8[(Math.imul(matrixNum$0,10)+388082)]=0);
(U8[(Math.imul(matrixNum$0,10)+388083)]=0);
(S16[(Math.imul(matrixNum$0,10)+388084)>>1]=256);
(S16[(Math.imul(matrixNum$0,10)+388086)>>1]=256);
(U16[(Math.imul(matrixNum$0,10)+388088)>>1]=0);
}
function f_AllocOamMatrix(){let i$0,bit$1,bitmap$2;
i$0=0;
bit$1=1;
bitmap$2=U32[97525];
while((i$0<32)){{if(!(((bitmap$2&bit$1)>>>0))){{(U32[97525]=((U32[97525]|bit$1)>>>0));
{const r=i$0;return r;}}}
(i$0=((i$0+1|0)&255));
(bit$1=(bit$1<<1>>>0));}}
return 255;
}
function f_SetSpriteSheetFrameTileNum(sprite$0){let tileOffset$1;
if((U8[(sprite$0+63)]>>>6&1)){{tileOffset$1=((U16[(S32[(S32[(sprite$0+8)>>2]+(U8[(sprite$0+42)]<<2))>>2]+(U8[(sprite$0+43)]<<2))>>1]&65535)<<16>>16);
if((tileOffset$1<0)){(tileOffset$1=0);}
(U16[(sprite$0+4)>>1]=U16[(sprite$0+4)>>1]&-1024|((((U16[(sprite$0+64)>>1]&1023)+tileOffset$1|0)&65535)&1023)<<0);}}
}
function f_GetSpriteTileStartByTag(tag$0){let index$1;
index$1=f_IndexOfSpriteTileTag(tag$0);
if((index$1===255)){return 65535;}
{const r=U16[((index$1<<2)+390104)>>1];return r;}
}
function f_IndexOfSpriteTileTag(tag$0){let i$1;
(i$1=0);
for(;(i$1<64);(i$1=(i$1+1>>>0))){if((U16[((i$1<<1)+390360)>>1]===tag$0)){{const r=(i$1&255);return r;}}}
return 255;
}
function f_AllocSpriteTiles(tileCount$0){let i$1,start$2,numTilesFound$3,$0,$1;
if((tileCount$0===0)){{(i$1=U16[195244]);
for(;(i$1<1024);(i$1=((i$1+1|0)&65535))){{($0=(i$1/8|0),U8[($0+390492)]=((U8[($0+390492)]&(~(1<<(i$1%8|0))))&255));}}
return 0;}}
(i$1=U16[195244]);
for(;;){{while(((U8[((i$1/8|0)+390492)]>>(i$1%8|0))&1)){{(i$1=((i$1+1|0)&65535));
if((i$1===1024)){return (-1);}}}
(start$2=(i$1<<16>>16));
(numTilesFound$3=1);
while((numTilesFound$3!==tileCount$0)){{(i$1=((i$1+1|0)&65535));
if((i$1===1024)){return (-1);}
if(!(((U8[((i$1/8|0)+390492)]>>(i$1%8|0))&1))){(numTilesFound$3=((numTilesFound$3+1|0)&65535));}else {break;}}}
if((numTilesFound$3===tileCount$0)){break;}}}
(i$1=(start$2&65535));
for(;(i$1<(tileCount$0+start$2|0));(i$1=((i$1+1|0)&65535))){{($1=(i$1/8|0),U8[($1+390492)]=((U8[($1+390492)]|(1<<(i$1%8|0)))&255));}}
{const r=start$2;return r;}
}
function f_CalcCenterToCornerVec(sprite$0,shape$1,size$2,affineMode$3){let x$4,y$5;
x$4=U8[(((shape$1<<3)+2126404)+(size$2<<1))];
y$5=U8[((((shape$1<<3)+2126404)+(size$2<<1))+1)];
if((affineMode$3&2)){{(x$4=(Math.imul(x$4,2)&255));
(y$5=(Math.imul(y$5,2)&255));}}
(S8[(sprite$0+40)]=(x$4<<24>>24));
(S8[(sprite$0+41)]=(y$5<<24>>24));
}
function f_ResetSprite(sprite$0){
copy(sprite$0,2126428,72);
}
function f_SetGpuRegsForTitleScreenRun_4(){
f_SetGpuRegBits(0,32768);
f_SetGpuReg(74,16159);
f_SetGpuReg(80,129);
f_SetGpuReg(84,13);
}
function f_Task_FlameSpawner_4(taskId$0){let data$1,x$2,y$3,xspeed$4,yspeed$5,i$6;
data$1=(Math.imul(taskId$0,40)+389436);
switch(S16[data$1>>1]){case 0:
f_TitleScreen_srand_4(taskId$0,3,30840);
(S16[data$1>>1]=((S16[data$1>>1]+1|0)<<16>>16));
break;
case 1:
(S16[(data$1+2)>>1]=((S16[(data$1+2)>>1]+1|0)<<16>>16));
if((S16[(data$1+2)>>1]>=S16[(data$1+4)>>1])){{(S16[(data$1+2)>>1]=0);
f_TitleScreen_rand_4(taskId$0,3);
(S16[(data$1+4)>>1]=18);
(xspeed$4=((f_TitleScreen_rand_4(taskId$0,3)%4|0)-2|0));
(yspeed$5=((f_TitleScreen_rand_4(taskId$0,3)%8|0)-16|0));
(y$3=((f_TitleScreen_rand_4(taskId$0,3)%3|0)+116|0));
(x$2=(f_TitleScreen_rand_4(taskId$0,3)%240|0));
f_CreateFlameSprite_4(x$2,y$3,xspeed$4,yspeed$5,((((f_TitleScreen_rand_4(taskId$0,3)%16|0)<8)?0:1)>>>0));
(i$6=0);
for(;(i$6<15);(i$6=(i$6+1|0))){{f_CreateFlameSprite_4((S16[(data$1+10)>>1]+U8[(i$6+2126532)]|0),y$3,xspeed$4,yspeed$5,1);
(xspeed$4=((f_TitleScreen_rand_4(taskId$0,3)%4|0)-2|0));
(yspeed$5=((f_TitleScreen_rand_4(taskId$0,3)%8|0)-16|0));}}
(S16[(data$1+10)>>1]=((S16[(data$1+10)>>1]+1|0)<<16>>16));
if((S16[(data$1+10)>>1]>3)){(S16[(data$1+10)>>1]=0);}}}}
}
function f_CreateFlameSprite_4(x$0,y$1,xspeed$2,yspeed$3,createFlame$4){let spriteId$5;
if(createFlame$4){(spriteId$5=(f_CreateSpriteUnchecked(2126548,(x$0<<16>>16),(y$1<<16>>16),0)&255));}else {(spriteId$5=(f_CreateSpriteUnchecked(2126580,(x$0<<16>>16),(y$1<<16>>16),0)&255));}
if((spriteId$5!==64)){{(S16[(Math.imul(spriteId$5,72)+383166)>>1]=(Math.imul(x$0,16)<<16>>16));
(S16[((Math.imul(spriteId$5,72)+383166)+2)>>1]=(xspeed$2<<16>>16));
(S16[((Math.imul(spriteId$5,72)+383166)+4)>>1]=(Math.imul(y$1,16)<<16>>16));
(S16[((Math.imul(spriteId$5,72)+383166)+6)>>1]=(yspeed$3<<16>>16));
(S16[((Math.imul(spriteId$5,72)+383166)+8)>>1]=0);
(S16[((Math.imul(spriteId$5,72)+383166)+10)>>1]=((Math.imul(xspeed$2,yspeed$3)%16|0)<<16>>16));
(S16[((Math.imul(spriteId$5,72)+383166)+12)>>1]=(createFlame$4<<16>>16));
(S32[(Math.imul(spriteId$5,72)+383148)>>2]=38);
return 1;}}
return 0;
}
function f_SpriteCallback_TitleScreenFlame_4(sprite$0){let data$1,$0;
data$1=(sprite$0+46);
(S16[data$1>>1]=((S16[data$1>>1]-S16[(data$1+2)>>1]|0)<<16>>16));
(S16[(sprite$0+32)>>1]=((S16[data$1>>1]>>4)<<16>>16));
if((S16[(sprite$0+32)>>1]<(-8))){{f_DestroySprite(sprite$0);
return;}}
(S16[(data$1+4)>>1]=((S16[(data$1+4)>>1]+S16[(data$1+6)>>1]|0)<<16>>16));
(S16[(sprite$0+34)>>1]=((S16[(data$1+4)>>1]>>4)<<16>>16));
if(!!((S16[(sprite$0+34)>>1]<16)||(S16[(sprite$0+34)>>1]>200))){{f_DestroySprite(sprite$0);
return;}}
if((U8[(sprite$0+63)]>>>4&1)){{f_DestroySprite(sprite$0);
return;}}
if(!!((S16[(data$1+14)>>1]!==0)&&(($0=((S16[(data$1+14)>>1]-1|0)<<16>>16),S16[(data$1+14)>>1]=$0,$0)===0))){{f_StartSpriteAnim(sprite$0,0);
(U8[(sprite$0+62)]=U8[(sprite$0+62)]&-5|(0&1)<<2);}}
}
function f_StartSpriteAnim(sprite$0,animNum$1){
(U8[(sprite$0+42)]=animNum$1);
(U8[(sprite$0+63)]=U8[(sprite$0+63)]&-5|(1&1)<<2);
(U8[(sprite$0+63)]=U8[(sprite$0+63)]&-17|(0&1)<<4);
}
function f_DestroySprite(sprite$0){let i$1,tileEnd$2,$0;
if((U8[(sprite$0+62)]&1)){{if(!((U8[(sprite$0+63)]>>>6&1))){{tileEnd$2=(((U16[(S32[(sprite$0+12)>>2]+4)>>1]/32|0)+(U16[(sprite$0+4)>>1]&1023)|0)&65535);
(i$1=((U16[(sprite$0+4)>>1]&1023)&65535));
for(;(i$1<tileEnd$2);(i$1=((i$1+1|0)&65535))){{($0=(i$1/8|0),U8[($0+390492)]=((U8[($0+390492)]&(~(1<<(i$1%8|0))))&255));}}}}
f_ResetSprite(sprite$0);}}
}
function f_TitleScreen_rand_4(taskId$0,field$1){let rngval$2;
(rngval$2=f_GetWordTaskArg(taskId$0,field$1));
(rngval$2=((Math.imul(1103515245,rngval$2)>>>0)+24691>>>0));
f_SetWordTaskArg(taskId$0,field$1,rngval$2);
{const r=((rngval$2>>>16)&65535);return r;}
}
function f_SetWordTaskArg(taskId$0,dataElem$1,value$2){
if((dataElem$1<15)){{(S16[((Math.imul(taskId$0,40)+389436)+(dataElem$1<<1))>>1]=(value$2<<16>>16));
(S16[((Math.imul(taskId$0,40)+389436)+((dataElem$1+1|0)<<1))>>1]=((value$2>>>16)<<16>>16));}}
}
function f_GetWordTaskArg(taskId$0,dataElem$1){
if((dataElem$1<15)){{const r=(((S16[((Math.imul(taskId$0,40)+389436)+(dataElem$1<<1))>>1]&65535)|(S16[((Math.imul(taskId$0,40)+389436)+((dataElem$1+1|0)<<1))>>1]<<16))>>>0);return r;}}else {return 0;}
}
function f_TitleScreen_srand_4(taskId$0,field$1,seed$2){
f_SetWordTaskArg(taskId$0,field$1,seed$2);
}
function f_SetTitleScreenScene_FadeIn_4(data$0){let palettes$1;
switch(S16[(data$0+2)>>1]){case 0:
(S16[(data$0+4)>>1]=0);
(S16[(data$0+2)>>1]=((S16[(data$0+2)>>1]+1|0)<<16>>16));
break;
case 1:
(S16[(data$0+4)>>1]=((S16[(data$0+4)>>1]+1|0)<<16>>16));
if((S16[(data$0+4)>>1]>10)){{f_TintPalette_GrayScale2(381392,16);
f_BeginNormalPaletteFade(8192,9,16,0,0);
(S16[(data$0+2)>>1]=((S16[(data$0+2)>>1]+1|0)<<16>>16));}}
break;
case 2:
if(!((U8[380967]>>>7&1))){{(S16[(data$0+4)>>1]=0);
(S16[(data$0+2)>>1]=((S16[(data$0+2)>>1]+1|0)<<16>>16));}}
break;
case 3:
(S16[(data$0+4)>>1]=((S16[(data$0+4)>>1]+1|0)<<16>>16));
if((S16[(data$0+4)>>1]>36)){{f_CreateTask(39,3);
f_BlendPalettesGradually(8192,(-4),1,16,32734,0,0);
(S16[(data$0+4)>>1]=0);
(S16[(data$0+2)>>1]=((S16[(data$0+2)>>1]+1|0)<<16>>16));}}
break;
case 4:
if(!(f_IsBlendPalettesGraduallyTaskActive(0))){{f_BlendPalettesGradually(8192,(-4),15,0,32734,0,0);
(S16[(data$0+2)>>1]=((S16[(data$0+2)>>1]+1|0)<<16>>16));}}
break;
case 5:
(S16[(data$0+4)>>1]=((S16[(data$0+4)>>1]+1|0)<<16>>16));
if((S16[(data$0+4)>>1]>20)){{(S16[(data$0+4)>>1]=0);
f_BlendPalettesGradually(8192,(-4),1,16,32734,0,0);
(S16[(data$0+2)>>1]=((S16[(data$0+2)>>1]+1|0)<<16>>16));}}
break;
case 6:
if(!(f_IsBlendPalettesGraduallyTaskActive(0))){{f_BlendPalettesGradually(8192,(-4),15,0,32734,0,0);
(S16[(data$0+2)>>1]=((S16[(data$0+2)>>1]+1|0)<<16>>16));}}
break;
case 7:
(S16[(data$0+4)>>1]=((S16[(data$0+4)>>1]+1|0)<<16>>16));
if((S16[(data$0+4)>>1]>20)){{(S16[(data$0+4)>>1]=0);
f_BlendPalettesGradually(8192,(-3),0,16,32734,0,0);
(S16[(data$0+2)>>1]=((S16[(data$0+2)>>1]+1|0)<<16>>16));}}
break;
case 8:
if(!(f_IsBlendPalettesGraduallyTaskActive(0))){{(S16[(data$0+10)>>1]=1);
(palettes$1=((8191|(65536<<(f_CreateBlankSprite_4()|0)))>>>0));
f_BlendPalettes(palettes$1,16,32734);
f_BeginNormalPaletteFade(palettes$1,1,16,0,32734);
f_ShowBg(0);
do{{do{{H.CpuSet(2115456,381392,16);}}while(false);}}while(false);
f_BlendPalettesGradually(8192,1,15,0,32734,0,0);
(S16[(data$0+2)>>1]=((S16[(data$0+2)>>1]+1|0)<<16>>16));}}
break;
case 9:
if(!!(!(f_IsBlendPalettesGraduallyTaskActive(0))&&!((U8[380967]>>>7&1)))){{f_SetTitleScreenScene_4(data$0,3);}}
break;}
}
function f_ShowBg(bg$0){
f_ShowBgInternal_13(bg$0);
f_SyncBgVisibilityAndMode_13();
}
function f_SyncBgVisibilityAndMode_13(){
f_SetGpuReg(0,(((f_GetGpuReg(0)&(-3848))|U16[195314])&65535));
}
function f_ShowBgInternal_13(bg$0){let value$1;
if(!!(!(f_IsInvalidBg(bg$0))&&(U8[((bg$0<<1)+390620)]&1))){{(value$1=((((((((U8[((bg$0<<1)+390620)]>>>4&3)|((U8[((bg$0<<1)+390621)]&3)<<2))|((U8[((bg$0<<1)+390620)]>>>6&1)<<6))|((U8[((bg$0<<1)+390621)]>>>7&1)<<7))|((U8[((bg$0<<1)+390621)]>>>2&31)<<8))|((U8[((bg$0<<1)+390620)]>>>7&1)<<13))|((U8[((bg$0<<1)+390620)]>>>2&3)<<14))&65535));
f_SetGpuReg((((bg$0<<1>>>0)+8>>>0)&255),value$1);
(U16[195314]=((U16[195314]|(1<<((bg$0+8>>>0)|0)))&65535));
(U16[195314]=((U16[195314]&3847)&65535));}}
}
function f_IsInvalidBg(bg$0){
if((bg$0>=4)){return 1;}else {return 0;}
}
function f_CreateBlankSprite_4(){
f_CreateSprite(2126692,24,144,0);
{const r=f_IndexOfSpritePaletteTag(2);return r;}
}
function f_CreateSprite(template$0,x$1,y$2,subpriority$3){let spriteId$4;
spriteId$4=f_CreateSpriteUnchecked(template$0,x$1,y$2,subpriority$3);
do{{if(!(spriteId$4<64)){H.FatalfCrashScreen((H.__builtin_return_address(0)|0),2126732,0,0);}}}while(false);
{const r=spriteId$4;return r;}
}
function f_IsBlendPalettesGraduallyTaskActive(id$0){let i$1;
(i$1=0);
for(;(i$1<16);(i$1=(i$1+1|0))){if(!!(!!((U8[(Math.imul(i$1,40)+389432)]===1)&&(S32[(Math.imul(i$1,40)+389428)>>2]===40))&&(S16[((Math.imul(i$1,40)+389436)+16)>>1]===id$0))){return 1;}}
return 0;
}
function f_Task_BlendPalettesGradually_12(taskId$0){let palettes$1,data$2,target$3,$0;
(data$2=(Math.imul(taskId$0,40)+389436));
(palettes$1=f_GetWordTaskArg(taskId$0,5));
if((($0=((S16[(data$2+8)>>1]+1|0)<<16>>16),S16[(data$2+8)>>1]=$0,$0)>S16[(data$2+6)>>1])){{(S16[(data$2+8)>>1]=0);
f_BlendPalettes(palettes$1,(S16[data$2>>1]&255),(S16[(data$2+14)>>1]>>>0));
(target$3=S16[(data$2+2)>>1]);
if((S16[data$2>>1]===target$3)){{f_DestroyTask(taskId$0);}}else {{(S16[data$2>>1]=((S16[data$2>>1]+S16[(data$2+4)>>1]|0)<<16>>16));
if((S16[(data$2+4)>>1]>=0)){{if((S16[data$2>>1]<target$3)){return;}}}else {if((S16[data$2>>1]>target$3)){{return;}}}
(S16[data$2>>1]=target$3);}}}}
}
function f_BlendPalettesGradually(selectedPalettes$0,delay$1,coeff$2,coeffTarget$3,color$4,priority$5,id$6){let taskId$7,$0;
(taskId$7=f_CreateTask(40,priority$5));
(S16[(Math.imul(taskId$7,40)+389436)>>1]=coeff$2);
(S16[((Math.imul(taskId$7,40)+389436)+2)>>1]=coeffTarget$3);
if((delay$1>=0)){{(S16[((Math.imul(taskId$7,40)+389436)+6)>>1]=delay$1);
(S16[((Math.imul(taskId$7,40)+389436)+4)>>1]=1);}}else {{(S16[((Math.imul(taskId$7,40)+389436)+6)>>1]=0);
(S16[((Math.imul(taskId$7,40)+389436)+4)>>1]=(((-delay$1|0)+1|0)<<16>>16));}}
if((coeffTarget$3<coeff$2)){($0=(Math.imul(taskId$7,40)+389436),S16[($0+4)>>1]=(Math.imul(S16[($0+4)>>1],(-1))<<16>>16));}
f_SetWordTaskArg(taskId$7,5,selectedPalettes$0);
(S16[((Math.imul(taskId$7,40)+389436)+14)>>1]=(color$4<<16>>16));
(S16[((Math.imul(taskId$7,40)+389436)+16)>>1]=id$6);
F[S32[(Math.imul(taskId$7,40)+389428)>>2]](taskId$7);
}
function f_Task_TitleScreen_SlideWin0_4(taskId$0){let data$1;
data$1=(Math.imul(taskId$0,40)+389436);
switch(S16[data$1>>1]){case 0:
f_SetGpuRegBits(0,8192);
f_SetGpuReg(72,63);
f_SetGpuReg(74,55);
f_SetGpuReg(68,160);
f_SetGpuReg(64,0);
f_BlendPalettes(16384,0,0);
(S16[data$1>>1]=((S16[data$1>>1]+1|0)<<16>>16));
break;
case 1:
(S16[(data$1+2)>>1]=((S16[(data$1+2)>>1]+384|0)<<16>>16));
(S16[(data$1+4)>>1]=((S16[(data$1+2)>>1]>>4)<<16>>16));
if((S16[(data$1+4)>>1]>=240)){{(S16[(data$1+4)>>1]=240);
(S16[data$1>>1]=((S16[data$1>>1]+1|0)<<16>>16));}}
f_SetGpuReg(64,((0|S16[(data$1+4)>>1])&65535));
break;
case 2:
(S16[(data$1+6)>>1]=((S16[(data$1+6)>>1]+1|0)<<16>>16));
if((S16[(data$1+6)>>1]>=10)){{(S16[(data$1+6)>>1]=0);
(S16[data$1>>1]=((S16[data$1>>1]+1|0)<<16>>16));}}
break;
case 3:
f_SetGpuReg(74,59);
f_SetGpuReg(64,61680);
f_ChangeBgX(2,(-61440),0);
f_BlendPalettes(32768,0,0);
(S16[(data$1+2)>>1]=3840);
(S16[data$1>>1]=((S16[data$1>>1]+1|0)<<16>>16));
break;
case 4:
(S16[(data$1+2)>>1]=((S16[(data$1+2)>>1]-384|0)<<16>>16));
(S16[(data$1+4)>>1]=((S16[(data$1+2)>>1]>>4)<<16>>16));
if((S16[(data$1+4)>>1]<=0)){{(S16[(data$1+4)>>1]=0);
(S16[data$1>>1]=((S16[data$1>>1]+1|0)<<16>>16));}}
f_ChangeBgX(2,((-S16[(data$1+4)>>1]|0)<<8),0);
f_SetGpuReg(64,(((S16[(data$1+4)>>1]<<8)|240)&65535));
break;
case 5:
f_ClearGpuRegBits(0,8192);
f_DestroyTask(taskId$0);
break;}
}
function f_ChangeBgX(bg$0,value$1,op$2){let mode$3,temp1$4,temp2$5,$0,$1;
if(!!(f_IsInvalidBg(bg$0)||!(f_GetBgControlAttribute_13(bg$0,1)))){{return (-1);}}
switch(op$2){case 0:
default:
(S32[((bg$0<<4)+390640)>>2]=value$1);
break;
case 1:
($0=(bg$0<<4),S32[($0+390640)>>2]=(S32[($0+390640)>>2]+value$1|0));
break;
case 2:
($1=(bg$0<<4),S32[($1+390640)>>2]=(S32[($1+390640)>>2]-value$1|0));
break;}
(mode$3=f_GetBgMode());
switch(bg$0){case 0:
(temp1$4=((S32[97660]>>8)&65535));
f_SetGpuReg(16,temp1$4);
break;
case 1:
(temp1$4=((S32[97664]>>8)&65535));
f_SetGpuReg(20,temp1$4);
break;
case 2:
if((mode$3===0)){{(temp1$4=((S32[97668]>>8)&65535));
f_SetGpuReg(24,temp1$4);}}else {{(temp1$4=((S32[97668]>>16)&65535));
(temp2$5=((S32[97668]&65535)&65535));
f_SetGpuReg(42,temp1$4);
f_SetGpuReg(40,temp2$5);}}
break;
case 3:
if((mode$3===0)){{(temp1$4=((S32[97672]>>8)&65535));
f_SetGpuReg(28,temp1$4);}}else {if((mode$3===2)){{(temp1$4=((S32[97672]>>16)&65535));
(temp2$5=((S32[97672]&65535)&65535));
f_SetGpuReg(58,temp1$4);
f_SetGpuReg(56,temp2$5);}}}
break;}
{const r=S32[((bg$0<<4)+390640)>>2];return r;}
}
function f_GetBgMode(){
{const r=((U16[195314]&7)>>>0);return r;}
}
function f_GetBgControlAttribute_13(bg$0,attributeId$1){
if(!!(!(f_IsInvalidBg(bg$0))&&(U8[((bg$0<<1)+390620)]&1))){{switch(attributeId$1){case 1:
{const r=(U8[((bg$0<<1)+390620)]&1);return r;}
case 2:
{const r=(U8[((bg$0<<1)+390621)]&3);return r;}
case 3:
{const r=(U8[((bg$0<<1)+390621)]>>>2&31);return r;}
case 4:
{const r=(U8[((bg$0<<1)+390620)]>>>2&3);return r;}
case 5:
{const r=(U8[((bg$0<<1)+390621)]>>>7&1);return r;}
case 6:
{const r=(U8[((bg$0<<1)+390620)]>>>4&3);return r;}
case 7:
{const r=(U8[((bg$0<<1)+390620)]>>>6&1);return r;}
case 8:
{const r=(U8[((bg$0<<1)+390620)]>>>7&1);return r;}}}}
return 255;
}
function f_TintPalette_GrayScale2(palette$0,count$1){let r$2,g$3,b$4,i$5,gray$6,$0;
(i$5=0);
for(;(i$5<count$1);(i$5=(i$5+1>>>0))){{(r$2=(U16[palette$0>>1]&31));
(g$3=((U16[palette$0>>1]>>5)&31));
(b$4=((U16[palette$0>>1]>>10)&31));
(gray$6=((((Math.imul(r$2,76)+Math.imul(g$3,151)|0)+Math.imul(b$4,29)|0)>>8)>>>0));
if((gray$6>31)){(gray$6=31);}
(gray$6=U8[(gray$6+2126760)]);
(U16[($0=palette$0,palette$0=($0+2|0),$0)>>1]=((((((gray$6<<10>>>0)|(gray$6<<5>>>0))>>>0)|gray$6)>>>0)&65535));}}
}
function f_SetTitleScreenScene_FlashSprite_4(data$0){
switch(S16[(data$0+2)>>1]){case 0:
f_SetGpuReg(80,130);
f_SetGpuReg(84,0);
(S16[(data$0+4)>>1]=128);
f_UpdateScanlineEffectRegBuffer_4(S16[(data$0+4)>>1]);
(S16[(data$0+2)>>1]=((S16[(data$0+2)>>1]+1|0)<<16>>16));
break;
case 1:
(S16[(data$0+4)>>1]=((S16[(data$0+4)>>1]-4|0)<<16>>16));
f_UpdateScanlineEffectRegBuffer_4(S16[(data$0+4)>>1]);
if((S16[(data$0+4)>>1]<0)){{(U8[390089]=3);
(S16[(data$0+2)>>1]=((S16[(data$0+2)>>1]+1|0)<<16>>16));}}
break;
case 2:
f_SetGpuReg(80,0);
f_SetGpuReg(84,0);
f_SetTitleScreenScene_4(data$0,2);}
}
function f_UpdateScanlineEffectRegBuffer_4(y$0){let i$1;
if((y$0>=0)){(U16[((Math.imul(U8[390088],1920)+390696)+(y$0<<1))>>1]=16);}
(i$1=0);
for(;(i$1<16);(i$1=(i$1+1|0))){{if(((y$0+i$1|0)>=0)){(U16[((Math.imul(U8[390088],1920)+390696)+((y$0+i$1|0)<<1))>>1]=((15-i$1|0)&65535));}
if(((y$0-i$1|0)>=0)){(U16[((Math.imul(U8[390088],1920)+390696)+((y$0-i$1|0)<<1))>>1]=((15-i$1|0)&65535));}}}
(i$1=(y$0+16|0));
for(;(i$1<160);(i$1=(i$1+1|0))){{if((i$1>=0)){(U16[((Math.imul(U8[390088],1920)+390696)+(i$1<<1))>>1]=0);}}}
(i$1=(y$0-16|0));
for(;(i$1>=0);(i$1=(i$1-1|0))){{if((i$1>=0)){(U16[((Math.imul(U8[390088],1920)+390696)+(i$1<<1))>>1]=0);}}}
}
function f_SetTitleScreenScene_Init_4(data$0){const fp=SP-=20;
f_HideBg(0);
f_ShowBg(1);
f_ShowBg(2);
f_ShowBg(3);
(S32[fp>>2]=4180);
(U32[(fp+4)>>2]=2724200449);
(U8[(fp+8)]=1);
(U8[(fp+9)]=0);
do{{{U16[(fp+12)>>1]=0;
do{{H.CpuSet((fp+12),390696,16777376);}}while(false);}}}while(false);
do{{{U16[(fp+16)>>1]=0;
do{{H.CpuSet((fp+16),392616,16777376);}}while(false);}}}while(false);
f_ScanlineEffect_SetParams(fp);
f_SetTitleScreenScene_4(data$0,1);
SP=fp+20;
}
function f_ScanlineEffect_SetParams(params$0){const fp=SP-=12;copy(fp+0,params$0,12);
if((U32[(fp+4)>>2]===2724200449)){{(S32[97517]=390698);
(S32[97518]=392618);
(S32[97521]=41);}}else {{(S32[97517]=390700);
(S32[97518]=392620);
(S32[97521]=42);}}
(U32[97520]=U32[(fp+4)>>2]);
(S32[97519]=S32[fp>>2]);
(U8[390089]=U8[(fp+8)]);
SP=fp+12;
}
function f_CopyValue32Bit_18(){let dest$0,src$1;
dest$0=S32[97519];
src$1=(Math.imul(U8[390088],1920)+390696);
(U32[dest$0>>2]=U32[src$1>>2]);
}
function f_CopyValue16Bit_18(){let dest$0,src$1;
dest$0=S32[97519];
src$1=(Math.imul(U8[390088],1920)+390696);
(U16[dest$0>>1]=U16[src$1>>1]);
}
function f_HideBg(bg$0){
f_HideBgInternal_13(bg$0);
f_SyncBgVisibilityAndMode_13();
}
function f_HideBgInternal_13(bg$0){
if(!(f_IsInvalidBg(bg$0))){{(U16[195314]=((U16[195314]&(~(1<<((bg$0+8>>>0)|0))))&65535));
(U16[195314]=((U16[195314]&3847)&65535));}}
}
function f_SetTitleScreenScene_4(data$0,sceneNum$1){
(S16[(data$0+2)>>1]=0);
(S16[data$0>>1]=sceneNum$1);
}
function f_SetPalOnOrCreateBlankSprite_4(hasCreatedBlankSprite$0){let palIdx$1;
if(hasCreatedBlankSprite$0){{(palIdx$1=f_IndexOfSpritePaletteTag(2));
f_LoadPalette(2126792,(256+(Math.imul(palIdx$1,16)>>>0)>>>0),32);}}else {f_CreateBlankSprite_4();}
}
function f_LoadMainTitleScreenPalsAndResetBgs_4(){let taskId$0;
(taskId$0=f_FindTaskIdByFunc(39));
if((taskId$0!==255)){f_DestroyTask(taskId$0);}
f_DestroyBlendPalettesGraduallyTask();
f_ResetPaletteFadeControl();
f_LoadPalette(2097280,0,416);
f_LoadPalette(2115456,208,32);
f_LoadPalette(2121376,240,32);
f_LoadPalette(2121376,224,32);
f_ResetBgPositions();
f_ClearGpuRegBits(0,57344);
f_ShowBg(1);
f_ShowBg(2);
f_ShowBg(0);
f_ShowBg(3);
}
function f_ResetBgPositions(){
f_ChangeBgX(0,0,0);
f_ChangeBgX(1,0,0);
f_ChangeBgX(2,0,0);
f_ChangeBgX(3,0,0);
f_ChangeBgY(0,0,0);
f_ChangeBgY(1,0,0);
f_ChangeBgY(2,0,0);
f_ChangeBgY(3,0,0);
}
function f_ChangeBgY(bg$0,value$1,op$2){let mode$3,temp1$4,temp2$5,$0,$1;
if(!!(f_IsInvalidBg(bg$0)||!(f_GetBgControlAttribute_13(bg$0,1)))){{return (-1);}}
switch(op$2){case 0:
default:
(S32[((bg$0<<4)+390644)>>2]=value$1);
break;
case 1:
($0=(bg$0<<4),S32[($0+390644)>>2]=(S32[($0+390644)>>2]+value$1|0));
break;
case 2:
($1=(bg$0<<4),S32[($1+390644)>>2]=(S32[($1+390644)>>2]-value$1|0));
break;}
(mode$3=f_GetBgMode());
switch(bg$0){case 0:
(temp1$4=((S32[97661]>>8)&65535));
f_SetGpuReg(18,temp1$4);
break;
case 1:
(temp1$4=((S32[97665]>>8)&65535));
f_SetGpuReg(22,temp1$4);
break;
case 2:
if((mode$3===0)){{(temp1$4=((S32[97669]>>8)&65535));
f_SetGpuReg(26,temp1$4);}}else {{(temp1$4=((S32[97669]>>16)&65535));
(temp2$5=((S32[97669]&65535)&65535));
f_SetGpuReg(46,temp1$4);
f_SetGpuReg(44,temp2$5);}}
break;
case 3:
if((mode$3===0)){{(temp1$4=((S32[97673]>>8)&65535));
f_SetGpuReg(30,temp1$4);}}else {if((mode$3===2)){{(temp1$4=((S32[97673]>>16)&65535));
(temp2$5=((S32[97673]&65535)&65535));
f_SetGpuReg(62,temp1$4);
f_SetGpuReg(60,temp2$5);}}}
break;}
{const r=S32[((bg$0<<4)+390644)>>2];return r;}
}
function f_ResetPaletteFadeControl(){
(U32[95238]=0);
(U8[380967]=U8[380967]&-127|(0&63)<<1);
(U8[380965]=U8[380965]&-127|(0&63)<<1);
(U32[95241]=U32[95241]&-1015809|(0&31)<<15);
(U16[190483]=U16[190483]&-497|(0&31)<<4);
(U16[190484]=U16[190484]&-32768|(0&32767)<<0);
(U8[380967]=U8[380967]&-129|(0&1)<<7);
(U8[380967]=U8[380967]&-127|(0&63)<<1);
(U8[380969]=U8[380969]&-129|(0&1)<<7);
(U8[380970]=U8[380970]&-2|(0&1)<<0);
(U8[380970]=U8[380970]&-9|(0&1)<<3);
(U8[380970]=U8[380970]&-17|(0&1)<<4);
(U8[380971]=U8[380971]&-5|(0&1)<<2);
(U16[190485]=U16[190485]&-993|(0&31)<<5);
(U8[380971]=U8[380971]&-9|(0&1)<<3);
(U8[380971]=U8[380971]&-241|(2&15)<<4);
}
function f_DestroyBlendPalettesGraduallyTask(){let taskId$0;
while(true){{(taskId$0=f_FindTaskIdByFunc(40));
if((taskId$0===255)){break;}
f_DestroyTask(taskId$0);}}
}
function f_ScheduleStopScanlineEffect_4(){
if(U8[390089]){(U8[390089]=3);}
f_SetGpuReg(80,0);
f_SetGpuReg(84,0);
}
function f_CreateTask(func$0,priority$1){let i$2;
(i$2=0);
for(;(i$2<16);(i$2=((i$2+1|0)&255))){{if(!(U8[(Math.imul(i$2,40)+389432)])){{(S32[(Math.imul(i$2,40)+389428)>>2]=func$0);
(U8[(Math.imul(i$2,40)+389435)]=priority$1);
f_InsertTask_11(i$2);
H.memset((Math.imul(i$2,40)+389436),0,32);
(U8[(Math.imul(i$2,40)+389432)]=1);
{const r=i$2;return r;}}}}}
return 0;
}
function f_InsertTask_11(newTaskId$0){let taskId$1;
taskId$1=f_FindFirstActiveTask_11();
if((taskId$1===16)){{(U8[(Math.imul(newTaskId$0,40)+389433)]=254);
(U8[(Math.imul(newTaskId$0,40)+389434)]=255);
return;}}
while(true){{if((U8[(Math.imul(newTaskId$0,40)+389435)]<U8[(Math.imul(taskId$1,40)+389435)])){{(U8[(Math.imul(newTaskId$0,40)+389433)]=U8[(Math.imul(taskId$1,40)+389433)]);
(U8[(Math.imul(newTaskId$0,40)+389434)]=taskId$1);
if((U8[(Math.imul(taskId$1,40)+389433)]!==254)){(U8[(Math.imul(U8[(Math.imul(taskId$1,40)+389433)],40)+389434)]=newTaskId$0);}
(U8[(Math.imul(taskId$1,40)+389433)]=newTaskId$0);
return;}}
if((U8[(Math.imul(taskId$1,40)+389434)]===255)){{(U8[(Math.imul(newTaskId$0,40)+389433)]=taskId$1);
(U8[(Math.imul(newTaskId$0,40)+389434)]=U8[(Math.imul(taskId$1,40)+389434)]);
(U8[(Math.imul(taskId$1,40)+389434)]=newTaskId$0);
return;}}
(taskId$1=U8[(Math.imul(taskId$1,40)+389434)]);}}
}
function f_BlendPalettes(selectedPalettes$0,coeff$1,color$2){
f_BlendPalettesFine(selectedPalettes$0,380976,382000,coeff$1,color$2);
}
function f_FreeTempTileDataBuffersIfPossible(){let i$0;
if(!(f_IsDma3ManagerBusyWithBgCopy())){{if(U16[197268]){{(i$0=0);
for(;(i$0<U16[197268]);(i$0=(i$0+1|0))){do{{f_Free(S32[((i$0<<2)+394540)>>2]);
(S32[((i$0<<2)+394540)>>2]=0);}}while(false);}
(U16[197268]=0);}}
return 0;}}else {{return 1;}}
}
function f_Free(pointer$0){
f_FreeInternal_19(S32[65536],pointer$0);
}
function f_FreeInternal_19(heapStart$0,pointer$1){let head$2,block$3,$0;
if(pointer$1){{head$2=heapStart$0;
block$3=(pointer$1+-16);
(U8[block$3]=U8[block$3]&-2|(0&1)<<0);
if((S32[(block$3+12)>>2]!==head$2)){{if(!((U8[S32[(block$3+12)>>2]]&1))){{(U32[(block$3+4)>>2]=U32[(block$3+4)>>2]&-262144|((((U32[(block$3+4)>>2]&262143)>>>0)+(16+((U32[(S32[(block$3+12)>>2]+4)>>2]&262143)>>>0)>>>0)>>>0)&262143)<<0);
(U16[(S32[(block$3+12)>>2]+2)>>1]=0);
(S32[(block$3+12)>>2]=S32[(S32[(block$3+12)>>2]+12)>>2]);
if((S32[(block$3+12)>>2]!==head$2)){(S32[(S32[(block$3+12)>>2]+8)>>2]=block$3);}}}}}
if((block$3!==head$2)){{if(!((U8[S32[(block$3+8)>>2]]&1))){{(S32[(S32[(block$3+8)>>2]+12)>>2]=S32[(block$3+12)>>2]);
if((S32[(block$3+12)>>2]!==head$2)){(S32[(S32[(block$3+12)>>2]+8)>>2]=S32[(block$3+8)>>2]);}
(U16[(block$3+2)>>1]=0);
($0=S32[(block$3+8)>>2],U32[($0+4)>>2]=U32[($0+4)>>2]&-262144|((((U32[($0+4)>>2]&262143)>>>0)+(16+((U32[(block$3+4)>>2]&262143)>>>0)>>>0)>>>0)&262143)<<0);}}}}}}
}
function f_IsDma3ManagerBusyWithBgCopy(){let i$0,div$1,mod$2,reqSpace$3,$0;
(i$0=0);
for(;(i$0<128);(i$0=(i$0+1|0))){{div$1=((i$0/32|0)&255);
mod$2=((i$0%32|0)&255);
if(((U32[((div$1<<2)+394668)>>2]&((1<<mod$2)>>>0))>>>0)){{reqSpace$3=(f_CheckForSpaceForDma3Request((i$0<<16>>16))<<24>>24);
if((reqSpace$3===(-1))){{return 1;}}
($0=(div$1<<2),U32[($0+394668)>>2]=((U32[($0+394668)>>2]&((~(1<<mod$2))>>>0))>>>0));}}}}
return 0;
}
function f_CheckForSpaceForDma3Request(index$0){let i$1;
i$1=0;
if((index$0===(-1))){{while((i$1<128)){{if((S32[(Math.imul(i$1,12)+263244)>>2]!==0)){return (-1);}
(i$1=(i$1+1|0));}}
return 0;}}else {{if((S32[(Math.imul(index$0,12)+263244)>>2]!==0)){return (-1);}
return 0;}}
}
function f_LoadSpriteGfxAndPals_4(){let i$0;
(i$0=0);
for(;((i$0>>>0)<4);(i$0=(i$0+1|0))){f_LoadCompressedSpriteSheet(((i$0<<3)+2126824));}
f_LoadSpritePalettes(2126856);
}
function f_LoadSpritePalettes(palettes$0){let i$1;
(i$1=0);
for(;(S32[(palettes$0+(i$1<<3))>>2]!==0);(i$1=(i$1+1>>>0))){if((f_LoadSpritePalette((palettes$0+(i$1<<3)))===255)){break;}}
}
function f_LoadSpritePalette(palette$0){let index$1,count$2;
index$1=f_IndexOfSpritePaletteTag(U16[(palette$0+4)>>1]);
if((index$1!==255)){{const r=index$1;return r;}}
(index$1=f_IndexOfSpritePaletteTag(65535));
if((index$1===255)){{if((S32[65538]===43)){{count$2=H.GetNumberOfActiveOWEs(1);
for(;(count$2>0);(count$2=(count$2-1>>>0))){{H.RemoveOldestGeneratedOWE();
(index$1=f_IndexOfSpritePaletteTag(65535));
if((index$1!==255)){break;}}}}}
if((index$1===255)){return 255;}}}
(U16[((index$1<<1)+383024)>>1]=U16[(palette$0+4)>>1]);
f_DoLoadSpritePalette(S32[palette$0>>2],((Math.imul(index$1,16)>>>0)&65535));
{const r=index$1;return r;}
}
function f_DoLoadSpritePalette(src$0,paletteOffset$1){
f_LoadPaletteFast(src$0,((256+paletteOffset$1|0)>>>0),32);
}
function f_LoadPaletteFast(src$0,offset$1,size$2){
if(((src$0&3)>>>0)){f_LoadPalette(src$0,offset$1,size$2);return;}
do{{H.CpuFastSet(src$0,((offset$1<<1)+380976),(((size$2/4>>>0)&2097151)>>>0));}}while(false);
do{{H.CpuFastSet(((offset$1<<1)+380976),((offset$1<<1)+382000),(((size$2/4>>>0)&2097151)>>>0));}}while(false);
}
function f_LoadCompressedSpriteSheet(src$0){let buffer$1,ret$2;
buffer$1=H.malloc_and_decompress(S32[src$0>>2],0);
ret$2=f_DoLoadCompressedSpriteSheet_27(src$0,buffer$1);
f_Free(buffer$1);
{const r=ret$2;return r;}
}
function f_DoLoadCompressedSpriteSheet_27(src$0,buffer$1){const fp=SP-=8;
(S32[fp>>2]=buffer$1);
(U16[(fp+4)>>1]=U16[(src$0+4)>>1]);
(U16[(fp+6)>>1]=U16[(src$0+6)>>1]);
{const r=f_LoadSpriteSheet(fp);SP=fp+8;return r;}
SP=fp+8;
}
function f_LoadSpriteSheet(sheet$0){
{const r=f_LoadSpriteSheetWithOffset_10(sheet$0,0,0);return r;}
}
function f_LoadSpriteSheetWithOffset_10(sheet$0,offset$1,compressedFast$2){let tileStart$3,i$4,frames$5,frameSize$6;
tileStart$3=f_AllocSpriteTiles(((U16[(sheet$0+4)>>1]/32|0)&65535));
if((tileStart$3<0)){{return 0;}}else {{f_AllocSpriteTileRange(U16[(sheet$0+6)>>1],(tileStart$3&65535),((U16[(sheet$0+4)>>1]/32|0)&65535));
if(compressedFast$2){{(frameSize$6=f_GetRlFastUncompSize(S32[sheet$0>>2]));
(frames$5=(((U16[(sheet$0+4)>>1]-offset$1>>>0)/frameSize$6>>>0)&255));
(i$4=0);
for(;(i$4<frames$5);(i$4=((i$4+1|0)&65535))){f_RlFastUncomp(S32[sheet$0>>2],(((Math.imul(32,tileStart$3)+offset$1)+Math.imul(i$4,frameSize$6))+131072),i$4,(((U16[(sheet$0+4)>>1]-offset$1>>>0)/frames$5>>>0)&65535));}}}else {{if(!!(!!(((((U16[(sheet$0+4)>>1]-offset$1>>>0)&31)>>>0)===0)&&(((S32[sheet$0>>2]&3)>>>0)===0))&&(((((Math.imul(32,tileStart$3)+offset$1)+131072)&3)>>>0)===0))){{do{{H.CpuFastSet(S32[sheet$0>>2],((Math.imul(32,tileStart$3)+offset$1)+131072),((((U16[(sheet$0+4)>>1]-offset$1>>>0)/4>>>0)&2097151)>>>0));}}while(false);}}else {{do{{do{{H.CpuSet(S32[sheet$0>>2],((Math.imul(32,tileStart$3)+offset$1)+131072),((0|((((U16[(sheet$0+4)>>1]-offset$1>>>0)/2>>>0)&2097151)>>>0))>>>0));}}while(false);}}while(false);}}}}
{const r=(tileStart$3&65535);return r;}}}
}
function f_AllocSpriteTileRange(tag$0,start$1,count$2){let freeIndex$3;
freeIndex$3=f_IndexOfSpriteTileTag(65535);
(U16[((freeIndex$3<<1)+390360)>>1]=tag$0);
{(U16[((freeIndex$3<<2)+390104)>>1]=start$1);
(U16[(((freeIndex$3<<2)+390104)+2)>>1]=count$2);}
}
function f_DecompressAndCopyTileDataToVram(bgId$0,src$1,size$2,offset$3,mode$4){const fp=SP-=4;let ptr$6,$0;
if((U16[197268]<32)){{ptr$6=H.malloc_and_decompress(src$1,fp);
if(!size$2){(size$2=U32[fp>>2]);}
if(ptr$6){{f_copy_decompressed_tile_data_to_vram(bgId$0,ptr$6,(size$2&65535),offset$3,mode$4);
(S32[((($0=U16[197268],U16[197268]=(($0+1|0)&65535),$0)<<2)+394540)>>2]=ptr$6);}}
{const r=ptr$6;SP=fp+4;return r;}}}
SP=fp+4;return 0;
SP=fp+4;
}
function f_copy_decompressed_tile_data_to_vram(bgId$0,src$1,size$2,offset$3,mode$4){
switch(mode$4){case 0:
{const r=f_LoadBgTiles(bgId$0,src$1,size$2,offset$3);return r;}
case 1:
{const r=f_LoadBgTilemap(bgId$0,src$1,size$2,offset$3);return r;}
default:
return 65535;}
}
function f_LoadBgTilemap(bg$0,src$1,size$2,destOffset$3){let cursor$4,$0;
cursor$4=f_LoadBgVram(bg$0,src$1,size$2,(Math.imul(destOffset$3,2)&65535),2,0,0);
if((cursor$4===255)){{return 65535;}}
($0=((cursor$4/32|0)<<2),U32[($0+394668)>>2]=((U32[($0+394668)>>2]|((1<<(cursor$4%32|0))>>>0))>>>0));
{const r=cursor$4;return r;}
}
function f_LoadBgVram(bg$0,src$1,size$2,destOffset$3,mode$4,compressedFast$5,frame$6){let offset$7,cursor$8;
if(!!!((frame$6===0)||(compressedFast$5===1))){if(!!(f_IsInvalidBg(bg$0)||!((U8[((bg$0<<1)+390620)]&1)))){return 255;}}
switch(mode$4){case 1:
(offset$7=(Math.imul((U8[((bg$0<<1)+390621)]&3),16384)&65535));
(offset$7=((destOffset$3+offset$7|0)&65535));
(cursor$8=(f_RequestDma3CopyComp(src$1,((offset$7+65536|0)|0),size$2,0,compressedFast$5,frame$6)<<24>>24));
if((cursor$8===(-1))){return 255;}
break;
case 2:
(offset$7=(Math.imul((U8[((bg$0<<1)+390621)]>>>2&31),2048)&65535));
(offset$7=((destOffset$3+offset$7|0)&65535));
(cursor$8=(f_RequestDma3CopyComp(src$1,((offset$7+65536|0)|0),size$2,0,compressedFast$5,frame$6)<<24>>24));
if((cursor$8===(-1))){return 255;}
break;
default:
(cursor$8=(-1));
break;}
{const r=(cursor$8&255);return r;}
}
function f_RequestDma3CopyComp(src$0,dest$1,size$2,mode$3,compressedFast$4,frame$5){let cursor$6,i$7;
i$7=0;
(U8[263236]=1);
(cursor$6=U8[264776]);
while((i$7<128)){{if((S32[(Math.imul(cursor$6,12)+263244)>>2]===0)){{(S32[(Math.imul(cursor$6,12)+263240)>>2]=src$0);
(S32[(Math.imul(cursor$6,12)+263244)>>2]=dest$1);
(U16[(Math.imul(cursor$6,12)+263248)>>1]=size$2);
(U8[(Math.imul(cursor$6,12)+263251)]=U8[(Math.imul(cursor$6,12)+263251)]&-9|(compressedFast$4&1)<<3);
(U8[(Math.imul(cursor$6,12)+263250)]=U8[(Math.imul(cursor$6,12)+263250)]&-256|(frame$5&255)<<0);
if((mode$3===1)){(U8[(Math.imul(cursor$6,12)+263251)]=U8[(Math.imul(cursor$6,12)+263251)]&-8|(1&7)<<0);}else {(U8[(Math.imul(cursor$6,12)+263251)]=U8[(Math.imul(cursor$6,12)+263251)]&-8|(3&7)<<0);}
(U8[263236]=0);
{const r=(cursor$6<<16>>16);return r;}}}
(cursor$6=((cursor$6+1|0)&127));
(i$7=(i$7+1|0));}}
(U8[263236]=0);
return (-1);
}
function f_LoadBgTiles(bg$0,src$1,size$2,destOffset$3){
{const r=f_LoadBgTilesComp(bg$0,src$1,size$2,destOffset$3,0,0);return r;}
}
function f_LoadBgTilesComp(bg$0,src$1,size$2,destOffset$3,compressedFast$4,frame$5){let tileOffset$6,cursor$7,$0;
if((bg$0>3)){return 65535;}
if((f_GetBgControlAttribute_13(bg$0,5)===0)){{(tileOffset$6=(Math.imul(((U16[((bg$0<<4)+390632)>>1]&1023)+destOffset$3|0),32)&65535));}}else {{(tileOffset$6=(Math.imul(((U16[((bg$0<<4)+390632)>>1]&1023)+destOffset$3|0),64)&65535));}}
if(compressedFast$4){(cursor$7=f_LoadBgVram(bg$0,src$1,size$2,tileOffset$6,1,1,frame$5));}else {(cursor$7=f_LoadBgVram(bg$0,src$1,size$2,tileOffset$6,1,0,frame$5));}
if((cursor$7===255)){{return 65535;}}
($0=((cursor$7/32|0)<<2),U32[($0+394668)>>2]=((U32[($0+394668)>>2]|((1<<(cursor$7%32|0))>>>0))>>>0));
if((U32[98671]===1)){f_BgTileAllocOp((bg$0|0),(tileOffset$6/32|0),(size$2/32|0),1);}
{const r=cursor$7;return r;}
}
function f_BgTileAllocOp(bg$0,offset$1,count$2,mode$3){let result$4;
result$4=f_BgTileAllocOpUnchecked(bg$0,offset$1,count$2,mode$3);
do{{if(!(result$4>0)){H.FatalfCrashScreen((H.__builtin_return_address(0)|0),2132544,0,0,2132554);}}}while(false);
{const r=result$4;return r;}
}
function f_BgTileAllocOpUnchecked(bg$0,offset$1,count$2,mode$3){let start$4,end$5,blockSize$6,blockStart$7,i$8,$0,$1,$2;
switch(mode$3){case 0:
(start$4=Math.imul(f_GetBgControlAttribute_13((bg$0>>>0),2),512));
(end$5=(start$4+1024|0));
if((end$5>2048)){(end$5=2048);}
(blockSize$6=0);
(blockStart$7=0);
((i$8=start$4),(offset$1=0));
for(;(i$8<end$5);((i$8=(i$8+1|0)),($0=offset$1,offset$1=($0+1|0),$0))){{if(!(((U8[((i$8/8|0)+394688)]>>(i$8%8|0))&1))){{if(blockSize$6){{(blockSize$6=(blockSize$6+1|0));
if((blockSize$6===count$2)){{const r=blockStart$7;return r;}}}}else {{(blockStart$7=offset$1);
(blockSize$6=1);}}}}else {{(blockSize$6=0);}}}}
return (-1);
case 1:
(start$4=(Math.imul(f_GetBgControlAttribute_13((bg$0>>>0),2),512)+offset$1|0));
(end$5=(start$4+count$2|0));
(i$8=start$4);
for(;(i$8<end$5);(i$8=(i$8+1|0))){($1=(i$8/8|0),U8[($1+394688)]=((U8[($1+394688)]|(1<<(i$8%8|0)))&255));}
break;
case 2:
(start$4=(Math.imul(f_GetBgControlAttribute_13((bg$0>>>0),2),512)+offset$1|0));
(end$5=(start$4+count$2|0));
(i$8=start$4);
for(;(i$8<end$5);(i$8=(i$8+1|0))){($2=(i$8/8|0),U8[($2+394688)]=((U8[($2+394688)]&(~(1<<(i$8%8|0))))&255));}
break;}
return 0;
}
function f_LoadPalette(src$0,offset$1,size$2){
do{{do{{H.CpuSet(src$0,((offset$1<<1)+380976),((0|(((size$2/2>>>0)&2097151)>>>0))>>>0));}}while(false);}}while(false);
do{{do{{H.CpuSet(src$0,((offset$1<<1)+382000),((0|(((size$2/2>>>0)&2097151)>>>0))>>>0));}}while(false);}}while(false);
}
function f_SetGpuRegBits(regOffset$0,mask$1){let regValue$2;
regValue$2=U16[(regOffset$0+264880)>>1];
f_SetGpuReg(regOffset$0,((regValue$2|mask$1)&65535));
}
function f_InitBgsFromTemplates(bgMode$0,templates$1,numTemplates$2){let i$3,bg$4;
f_SetBgModeInternal_13(bgMode$0);
f_ResetBgControlStructs();
(i$3=0);
for(;(i$3<numTemplates$2);(i$3=(i$3+1|0))){{(bg$4=(U8[(templates$1+(i$3<<2))]&3));
if((bg$4<4)){{f_SetBgControlAttributes_13(bg$4,(U8[(templates$1+(i$3<<2))]>>>2&3),(U16[(templates$1+(i$3<<2))>>1]>>>4&31),(U8[((templates$1+(i$3<<2))+1)]>>>1&3),(U8[((templates$1+(i$3<<2))+1)]>>>3&1),(U8[((templates$1+(i$3<<2))+1)]>>>4&3),0,0);
(U16[((bg$4<<4)+390632)>>1]=U16[((bg$4<<4)+390632)>>1]&-1024|(((U16[((templates$1+(i$3<<2))+2)>>1]&1023)&65535)&1023)<<0);
(U8[((bg$4<<4)+390633)]=U8[((bg$4<<4)+390633)]&-61|(0&15)<<2);
(S32[((bg$4<<4)+390636)>>2]=0);
(S32[((bg$4<<4)+390640)>>2]=0);
(S32[((bg$4<<4)+390644)>>2]=0);
(U8[((Math.imul((U8[(templates$1+(i$3<<2))]>>>2&3),512)/8|0)+394688)]=1);}}}}
}
function f_SetBgControlAttributes_13(bg$0,charBaseIndex$1,mapBaseIndex$2,screenSize$3,paletteMode$4,priority$5,mosaic$6,wraparound$7){
if(!(f_IsInvalidBg(bg$0))){{if((charBaseIndex$1!==255)){{(U8[((bg$0<<1)+390621)]=U8[((bg$0<<1)+390621)]&-4|(charBaseIndex$1&3)<<0);}}
if((mapBaseIndex$2!==255)){{(U8[((bg$0<<1)+390621)]=U8[((bg$0<<1)+390621)]&-125|(mapBaseIndex$2&31)<<2);}}
if((screenSize$3!==255)){{(U8[((bg$0<<1)+390620)]=U8[((bg$0<<1)+390620)]&-13|(screenSize$3&3)<<2);}}
if((paletteMode$4!==255)){{(U8[((bg$0<<1)+390621)]=U8[((bg$0<<1)+390621)]&-129|(paletteMode$4&1)<<7);}}
if((priority$5!==255)){{(U8[((bg$0<<1)+390620)]=U8[((bg$0<<1)+390620)]&-49|(priority$5&3)<<4);}}
if((mosaic$6!==255)){{(U8[((bg$0<<1)+390620)]=U8[((bg$0<<1)+390620)]&-65|(mosaic$6&1)<<6);}}
if((wraparound$7!==255)){{(U8[((bg$0<<1)+390620)]=U8[((bg$0<<1)+390620)]&-129|(wraparound$7&1)<<7);}}
(U8[((bg$0<<1)+390620)]=U8[((bg$0<<1)+390620)]&-2|(1&1)<<0);}}
}
function f_ResetBgControlStructs(){let i$0;
(i$0=0);
for(;(i$0<4);(i$0=(i$0+1|0))){{copy(((i$0<<1)+390620),2132568,2);}}
}
function f_SetBgModeInternal_13(bgMode$0){
(U16[195314]=((U16[195314]&(-8))&65535));
(U16[195314]=(((U16[195314]|bgMode$0)>>>0)&65535));
}
function f_ResetBgsAndClearDma3BusyFlags(enableWindowTileAutoAlloc$0){let i$1;
f_ResetBgs();
(i$1=0);
for(;(i$1<4);(i$1=(i$1+1|0))){{(U32[((i$1<<2)+394668)>>2]=0);}}
(U32[98671]=enableWindowTileAutoAlloc$0);
(i$1=0);
for(;((i$1>>>0)<256);(i$1=(i$1+1|0))){{(U8[(i$1+394688)]=0);}}
}
function f_ResetBgs(){
f_ResetBgControlStructs();
(U16[195314]=0);
f_SetTextModeAndHideBgs();
}
function f_SetTextModeAndHideBgs(){
f_SetGpuReg(0,((f_GetGpuReg(0)&(-3848))&65535));
}
function f_ResetGpuRegs_4(){
f_SetGpuReg(0,0);
f_SetGpuReg(80,0);
f_SetGpuReg(82,0);
f_SetGpuReg(84,0);
f_SetGpuReg(16,0);
f_SetGpuReg(18,0);
f_SetGpuReg(20,0);
f_SetGpuReg(22,0);
f_SetGpuReg(24,0);
f_SetGpuReg(26,0);
f_SetGpuReg(28,0);
f_SetGpuReg(30,0);
}
function f_ResetPaletteFade(){
f_ResetPaletteFadeControl();
}
function f_FreeAllSpritePalettes(){let i$0;
(U8[390096]=0);
(i$0=0);
for(;(i$0<16);(i$0=(i$0+1>>>0))){(U16[((i$0<<1)+383024)>>1]=65535);}
}
function f_ResetSpriteData(){
f_ResetOamRange(0,128);
(U8[387808]=0);
f_ResetAllSprites();
f_ClearSpriteCopyRequests();
f_ResetAffineAnimData();
f_FreeSpriteTileRanges();
(U8[388072]=64);
(U16[195244]=0);
f_AllocSpriteTiles(0);
(S16[193900]=0);
(S16[193902]=0);
}
function f_FreeSpriteTileRanges(){let i$0;
(i$0=0);
for(;(i$0<64);(i$0=(i$0+1>>>0))){{(U16[((i$0<<1)+390360)>>1]=65535);
{(U16[((i$0<<2)+390104)>>1]=0);
(U16[(((i$0<<2)+390104)+2)>>1]=0);}}}
}
function f_ResetAffineAnimData(){let i$0;
(U8[388076]=0);
(U32[97525]=0);
f_ResetOamMatrices();
(i$0=0);
for(;(i$0<32);(i$0=(i$0+1>>>0))){f_AffineAnimStateReset((i$0&255));}
}
function f_ResetOamMatrices(){let i$0;
(i$0=0);
for(;(i$0<32);(i$0=(i$0+1>>>0))){{(S16[((i$0<<3)+387812)>>1]=256);
(S16[((i$0<<3)+387814)>>1]=0);
(S16[((i$0<<3)+387816)>>1]=0);
(S16[((i$0<<3)+387818)>>1]=256);}}
}
function f_ClearSpriteCopyRequests(){let i$0;
(U8[388068]=0);
(U8[388400]=0);
(i$0=0);
for(;(i$0<64);(i$0=(i$0+1>>>0))){{(S32[((i$0<<4)+388404)>>2]=0);
(S32[((i$0<<4)+388408)>>2]=0);
(U16[((i$0<<4)+388412)>>1]=0);
(U8[((i$0<<4)+388416)]=0);}}
}
function f_ResetAllSprites(){let i$0;
(i$0=0);
for(;(i$0<64);(i$0=(i$0+1>>>0))){{f_ResetSprite((Math.imul(i$0,72)+383120));
(U8[(i$0+383056)]=(i$0&255));}}
f_ResetSprite((Math.imul(i$0,72)+383120));
}
function f_ResetOamRange(start$0,end$1){let i$2;
(i$2=start$0);
for(;(i$2<end$1);(i$2=(i$2+1>>>0))){copy(((i$2<<3)+262204),2126144,8);}
}
function f_ResetTasks(){let i$0;
(i$0=0);
for(;(i$0<16);(i$0=((i$0+1|0)&255))){{(U8[(Math.imul(i$0,40)+389432)]=0);
(S32[(Math.imul(i$0,40)+389428)>>2]=44);
(U8[(Math.imul(i$0,40)+389433)]=i$0);
(U8[(Math.imul(i$0,40)+389434)]=((i$0+1|0)&255));
(U8[(Math.imul(i$0,40)+389435)]=255);
H.memset((Math.imul(i$0,40)+389436),0,32);}}
(U8[389433]=254);
(U8[390034]=255);
}
function f_TaskDummy(taskId$0){

}
function f_StartTimer1(){

}
function f_SetVBlankCallback(callback$0){
(S32[65540]=callback$0);
}
function f_CB2_Copyright_1(){
f_SetUpCopyrightScreenFrlg();
f_AnimateSprites();
f_BuildOamBuffer();
}
function f_SetUpCopyrightScreenFrlg(){const fp=SP-=12;
switch(U8[263228]){case 0:
f_SetVBlankCallback(0);
f_SetGpuReg(80,0);
f_SetGpuReg(82,0);
f_SetGpuReg(84,0);
(U16[4096]=32767);
f_SetGpuReg(0,0);
f_SetGpuReg(16,0);
f_SetGpuReg(18,0);
do{{{U16[fp>>1]=0;
do{{H.HostDma(3,fp,65536,(-2130657280));}}while(false);}}}while(false);
do{{{U32[(fp+4)>>2]=0;
do{{H.HostDma(3,(fp+4),12288,(-2063597312));}}while(false);}}}while(false);
do{{{U16[(fp+8)>>1]=0;
do{{H.HostDma(3,(fp+8),8194,2164261375);}}while(false);}}}while(false);
f_ResetPaletteFade();
f_LoadCopyrightGraphics_3(0,14336,0);
f_ScanlineEffect_Stop();
f_ResetTasks();
f_ResetSpriteData();
f_FreeAllSpritePalettes();
f_BeginNormalPaletteFade(4294967295,0,16,0,65535);
f_SetGpuReg(8,1792);
f_EnableInterrupts(1);
f_SetVBlankCallback(45);
f_SetGpuReg(0,320);
f_SetSerialCallback(46);
f_GameCubeMultiBoot_Init(394944);
default:
f_UpdatePaletteFade();
(U8[263228]=((U8[263228]+1|0)&255));
f_GameCubeMultiBoot_Main(394944);
break;
case 140:
f_GameCubeMultiBoot_Main(394944);
if((U8[394946]!==1)){{f_BeginNormalPaletteFade(4294967295,0,0,16,0);
(U8[263228]=((U8[263228]+1|0)&255));}}
break;
case 141:
if(!(f_UpdatePaletteFade())){{(U8[263228]=((U8[263228]+1|0)&255));
if((U8[394946]!==0)){{if((U8[394946]===2)){{if((U32[8388651]===1698063175)){{do{{do{{H.CpuSet(2132572,33554432,2);}}while(false);}}while(false);
(U32[8388651]=1698063175);}}
f_GameCubeMultiBoot_ExecuteProgram(394944);}}}}else {{f_GameCubeMultiBoot_Quit();
f_SetSerialCallback(47);}}
SP=fp+12;return 0;}}
break;
case 142:
f_ResetSerial();
f_SetMainCallback2(48);
break;}
SP=fp+12;return 1;
SP=fp+12;
}
function f_CB2_WaitFadeBeforeSetUpIntro_3(){
if(!(f_UpdatePaletteFade())){{f_SetMainCallback2(49);
f_CreateTask(50,0);}}
}
function f_Task_HandleExpansionIntro(taskId$0){

}
function f_CB2_ExpansionIntro(){
f_SetMainCallback2(51);
}
function f_CB2_SetUpIntroFrlg(){const fp=SP-=12;
switch(U8[263228]){default:
(U8[263228]=0);
case 0:
f_SetVBlankCallback(0);
f_SetGpuReg(0,0);
f_InitHeap(264976,115968);
f_ResetTasks();
f_ResetSpriteData();
f_ResetPaletteFade();
f_ResetTempTileDataBuffers();
f_Intro_ResetGpuRegs_3();
do{{{U16[fp>>1]=0;
do{{H.HostDma(3,fp,65536,(-2130657280));}}while(false);}}}while(false);
do{{{U32[(fp+4)>>2]=0;
do{{H.HostDma(3,(fp+4),12288,(-2063597312));}}while(false);}}}while(false);
do{{{U16[(fp+8)>>1]=0;
do{{H.HostDma(3,(fp+8),8192,(-2130705920));}}while(false);}}}while(false);
f_FillPalette(0,0,1024);
f_ResetBgsAndClearDma3BusyFlags(0);
f_InitBgsFromTemplates(0,2132576,2);
break;
case 1:
f_LoadPalette(2132584,0,32);
f_DecompressAndCopyTileDataToVram(3,2132616,0,0,0);
f_DecompressAndCopyTileDataToVram(3,2132712,0,0,1);
f_LoadPalette(2133992,208,32);
break;
case 2:
if(!(f_FreeTempTileDataBuffersIfPossible())){{f_StartIntroSequence_3();
f_BlendPalettes(4294967295,16,0);
f_SetMainCallback2(52);
f_SetVBlankCallback(53);}}
SP=fp+12;return;}
(U8[263228]=((U8[263228]+1|0)&255));
SP=fp+12;
}
function f_VBlankCB_Intro_3(){
f_LoadOam();
f_ProcessSpriteCopyRequests();
f_TransferPlttBuffer();
}
function f_CB2_Intro_3(){
f_RunTasks();
f_AnimateSprites();
f_BuildOamBuffer();
f_UpdatePaletteFade();
}
function f_StartIntroSequence_3(){let ptr$0;
ptr$0=f_Alloc_(10428,0);
f_SetIntroCB_3(ptr$0,54);
(U8[(ptr$0+5)]=f_CreateTask(55,3));
f_SetWordTaskArg(U8[(ptr$0+5)],0,ptr$0);
}
function f_Task_CallIntroCallback_3(taskId$0){let ptr$1;
ptr$1=(f_GetWordTaskArg(taskId$0,0)|0);
if(!!((U16[131097]&13)&&(S32[ptr$1>>2]!==56))){f_SetIntroCB_3(ptr$1,56);}
F[S32[ptr$1>>2]](ptr$1);
}
function f_IntroCB_ExitToTitleScreen_3(this$0){
switch(U8[(this$0+4)]){case 0:
f_FillPalette(0,0,1024);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));
break;
case 1:
if(!(f_FreeTempTileDataBuffersIfPossible())){{f_DestroyTask(U8[(this$0+5)]);
f_Free(this$0);
f_DisableInterrupts(2);
f_SetHBlankCallback(0);
f_SetMainCallback2(57);}}
break;}
}
function f_CB2_InitTitleScreen(){
f_Finish_1(3);
}
function f_SetHBlankCallback(callback$0){
(S32[65541]=callback$0);
}
function f_DisableInterrupts(mask$0){

}
function f_IntroCB_Init_3(this$0){
switch(U8[(this$0+4)]){case 0:
f_InitWindowsChecked(2134024,16);
H.DecompressDataWithHeaderWram(2134040,(this$0+1084));
H.DecompressDataWithHeaderWram(2135192,(this$0+60));
f_FillBgTilemapBufferRect(2,0,0,0,32,32,17);
f_FillWindowPixelBuffer(0,0);
f_BlitBitmapToWindow(0,(this$0+1084),0,40,144,16);
f_PutWindowTilemap(0);
f_CopyWindowToVram(0,3);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));
break;
case 1:
if(!(f_IsDma3ManagerBusyWithBgCopy())){f_SetIntroCB_3(this$0,58);}
break;}
}
function f_IntroCB_GF_OpenWindow_3(this$0){
switch(U8[(this$0+4)]){case 0:
f_SetGpuRegBits(0,16384);
f_SetGpuReg(72,16128);
f_SetGpuReg(74,0);
f_SetGpuReg(66,240);
f_SetGpuReg(70,0);
(U16[(this$0+18)>>1]=0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));
break;
case 1:
f_ShowBg(3);
f_BlendPalettes(4294967295,0,0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));
break;
case 2:
(U16[(this$0+18)>>1]=((U16[(this$0+18)>>1]+8|0)&65535));
if((U16[(this$0+18)>>1]>=48)){(U16[(this$0+18)>>1]=48);}
f_SetGpuReg(70,((((80-U16[(this$0+18)>>1]|0)<<8)|(80+U16[(this$0+18)>>1]|0))&65535));
if((U16[(this$0+18)>>1]===48)){f_SetIntroCB_3(this$0,59);}
break;}
}
function f_IntroCB_GF_Star_3(this$0){let $0;
switch(U8[(this$0+4)]){case 0:
H.PlaySE(533);
f_GFScene_LoadGfxCreateStar_3();
(U16[(this$0+18)>>1]=0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));
break;
case 1:
if((($0=((U16[(this$0+18)>>1]+1|0)&65535),U16[(this$0+18)>>1]=$0,$0)===30)){{f_GFScene_StartNameSparklesSmall_3();
(U16[(this$0+18)>>1]=0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 2:
(U16[(this$0+18)>>1]=((U16[(this$0+18)>>1]+1|0)&65535));
if((U16[(this$0+18)>>1]===90)){f_SetIntroCB_3(this$0,60);}
break;}
}
function f_IntroCB_GF_RevealName_3(this$0){let $0,$1;
switch(U8[(this$0+4)]){case 0:
f_GFScene_StartNameSparklesBig_3();
(U16[(this$0+18)>>1]=0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));
break;
case 1:
if((($0=((U16[(this$0+18)>>1]+1|0)&65535),U16[(this$0+18)>>1]=$0,$0)>=40)){(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}
break;
case 2:
f_SetGpuReg(80,16196);
f_StartBlendTask(0,16,16,0,48,0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));
break;
case 3:
f_ShowBg(2);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));
break;
case 4:
if(!(f_IsBlendTaskActive())){{f_SetGpuReg(80,0);
(U16[(this$0+18)>>1]=0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 5:
if((($1=((U16[(this$0+18)>>1]+1|0)&65535),U16[(this$0+18)>>1]=$1,$1)>50)){f_SetIntroCB_3(this$0,61);}
break;}
}
function f_IntroCB_GF_RevealLogo_3(this$0){let $0,$1;
switch(U8[(this$0+4)]){case 0:
f_SetGpuReg(80,16208);
f_StartBlendTask(0,16,16,0,16,0);
(U16[(this$0+8)>>1]=0);
(U16[((this$0+8)+2)>>1]=16);
(U16[(this$0+18)>>1]=0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));
break;
case 1:
(S32[(this$0+20)>>2]=f_GFScene_CreateLogoSprite_3());
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));
break;
case 2:
if(!(f_IsBlendTaskActive())){{f_BlitBitmapToWindow(0,(this$0+60),56,6,32,64);
f_BlitBitmapToWindow(0,(this$0+1084),0,40,144,16);
f_CopyWindowToVram(0,2);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 3:
if(!(f_IsDma3ManagerBusyWithBgCopy())){{f_DestroySprite(S32[(this$0+20)>>2]);
f_GFScene_CreatePresentsSprite_3();
(U16[(this$0+18)>>1]=0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 4:
if((($0=((U16[(this$0+18)>>1]+1|0)&65535),U16[(this$0+18)>>1]=$0,$0)>90)){{f_SetGpuRegBits(80,4);
f_StartBlendTask(16,0,0,16,20,0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 5:
if(!(f_IsBlendTaskActive())){{f_HideBg(2);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 6:
f_ResetSpriteData();
f_FreeAllSpritePalettes();
(U16[(this$0+18)>>1]=0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));
break;
case 7:
if((($1=((U16[(this$0+18)>>1]+1|0)&65535),U16[(this$0+18)>>1]=$1,$1)>20)){{f_SetGpuReg(80,0);
f_SetIntroCB_3(this$0,62);}}
break;}
}
function f_IntroCB_Scene1_3(this$0){let $0;
switch(U8[(this$0+4)]){case 0:
f_SetVBlankCallback(0);
f_LoadPalette(2136216,16,32);
f_LoadPalette(2136248,32,32);
f_BlendPalettes(6,16,32767);
f_InitBgsFromTemplates(0,2136280,2);
f_DecompressAndCopyTileDataToVram(1,2136288,0,0,0);
f_DecompressAndCopyTileDataToVram(1,2140640,0,0,1);
f_ShowBg(1);
f_HideBg(0);
f_HideBg(2);
f_HideBg(3);
f_LoadFightSceneSpriteGraphics_3();
f_SetVBlankCallback(53);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));
break;
case 1:
if(!(f_FreeTempTileDataBuffersIfPossible())){{f_DecompressAndCopyTileDataToVram(0,2144736,0,0,0);
f_DecompressAndCopyTileDataToVram(0,2157536,0,0,1);
f_ResetBgPositions();
f_ShowBg(1);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 2:
if(!(f_FreeTempTileDataBuffersIfPossible())){{f_ShowBg(0);
f_CreateTask(63,0);
f_BeginNormalPaletteFade(6,(-2),16,0,32767);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 3:
if(!((U8[380967]>>>7&1))){{H.m4aSongNumStart(489);
(U16[(this$0+18)>>1]=0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 4:
if((($0=((U16[(this$0+18)>>1]+1|0)&65535),U16[(this$0+18)>>1]=$0,$0)===20)){{f_CreateTask(64,0);
f_Scene1_StartGrassScrolling_3();}}
if((U16[(this$0+18)>>1]>=30)){{f_BlendPalettes(4294967294,16,32767);
f_DestroyTask(f_FindTaskIdByFunc(63));
f_DestroyTask(f_FindTaskIdByFunc(64));
f_SetIntroCB_3(this$0,65);}}
break;
case 5:
if(!((U8[380967]>>>7&1))){{f_DestroyTask(f_FindTaskIdByFunc(63));
f_DestroyTask(f_FindTaskIdByFunc(64));
f_SetIntroCB_3(this$0,65);}}
break;}
}
function f_IntroCB_Scene2_3(this$0){let $0,$1;
switch(U8[(this$0+4)]){case 0:
f_BlendPalettes(4294967294,16,32767);
f_InitBgsFromTemplates(0,2161632,4);
f_DecompressAndCopyTileDataToVram(3,2161648,0,0,0);
f_DecompressAndCopyTileDataToVram(3,2163824,0,0,1);
f_ShowBg(3);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));
break;
case 1:
if(!(f_FreeTempTileDataBuffersIfPossible())){{f_SetVBlankCallback(0);
f_LoadPalette(2167920,16,96);
f_LoadPalette(2168016,80,32);
f_LoadPalette(2168048,96,32);
f_BlendPalettes(4294967294,16,32767);
f_DecompressAndCopyTileDataToVram(0,2168080,0,0,0);
f_DecompressAndCopyTileDataToVram(0,2168720,0,0,1);
f_DecompressAndCopyTileDataToVram(1,2170000,0,0,0);
f_DecompressAndCopyTileDataToVram(1,2175824,0,0,1);
f_DecompressAndCopyTileDataToVram(2,2177872,0,0,0);
f_DecompressAndCopyTileDataToVram(2,2181712,0,0,1);
f_ResetBgPositions();
f_ShowBg(0);
f_HideBg(1);
f_HideBg(2);
f_ChangeBgY(2,118272,0);
f_ChangeBgY(1,10240,0);
f_CreateTask(66,0);
f_Scene2_CreateMonSprites_3(this$0);
f_BlendPalettes(4294967294,16,32767);
f_SetVBlankCallback(53);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 2:
if(!(f_FreeTempTileDataBuffersIfPossible())){{f_BeginNormalPaletteFade(4294967294,(-2),16,0,32767);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 3:
if(!((U8[380967]>>>7&1))){{(U16[(this$0+18)>>1]=0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 4:
if((($0=((U16[(this$0+18)>>1]+1|0)&65535),U16[(this$0+18)>>1]=$0,$0)>=60)){{(U16[(this$0+18)>>1]=0);
f_DestroyTask(f_FindTaskIdByFunc(66));
f_Scene2_DestroyMonSprites_3(this$0);
f_CreateTask(67,0);
f_ChangeBgY(3,65536,0);
f_HideBg(0);
f_ShowBg(3);
f_ShowBg(1);
f_ShowBg(2);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 5:
if(!(f_IsDma3ManagerBusyWithBgCopy())){{(U16[(this$0+18)>>1]=0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 6:
if((($1=((U16[(this$0+18)>>1]+1|0)&65535),U16[(this$0+18)>>1]=$1,$1)>=60)){{f_DestroyTask(f_FindTaskIdByFunc(67));
f_SetIntroCB_3(this$0,68);}}
break;}
}
function f_IntroCB_Scene3_Entrance_3(this$0){let $0;
switch(U8[(this$0+4)]){case 0:
f_LoadPalette(2183760,16,64);
f_LoadPalette(2168016,80,32);
f_BlendPalettes(4294967294,16,32767);
f_InitBgsFromTemplates(0,2183824,2);
f_DecompressAndCopyTileDataToVram(1,2183832,0,0,0);
f_DecompressAndCopyTileDataToVram(1,2186616,0,0,1);
f_ShowBg(1);
f_HideBg(0);
f_HideBg(2);
f_HideBg(3);
f_ResetBgPositions();
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));
f_SetGpuRegBits(0,8192);
f_SetGpuRegBits(72,18);
f_ClearGpuRegBits(72,1);
f_SetGpuRegBits(74,0);
f_SetGpuReg(68,8320);
f_SetGpuReg(64,120);
break;
case 1:
if(!(f_FreeTempTileDataBuffersIfPossible())){{f_DecompressAndCopyTileDataToVram(0,2187896,0,0,0);
f_DecompressAndCopyTileDataToVram(0,2199128,0,0,1);
f_ChangeBgX(0,6144,0);
f_ChangeBgY(0,126976,0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 2:
if(!(f_FreeTempTileDataBuffersIfPossible())){{f_BlendPalettes(4294967294,0,32767);
f_ShowBg(0);
f_CreateTask(69,0);
f_Scene3_CreateNidorinoSprite_3(this$0);
f_Scene3_StartNidorinoEntrance_3(S32[(this$0+24)>>2],0,180,52);
f_CreateTask(70,0);
f_Scene3_StartBgScroll_3();
(U16[(this$0+18)>>1]=0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 3:
if((($0=((U16[(this$0+18)>>1]+1|0)&65535),U16[(this$0+18)>>1]=$0,$0)===16)){f_Scene3_CreateGrassSprite_3(this$0);}
if(!!(!(f_Scene3_IsNidorinoEntering_3(this$0))&&!(f_FuncIsActiveTask(70)))){f_SetIntroCB_3(this$0,71);}
break;}
}
function f_IntroCB_Scene3_Fight_3(this$0){const fp=SP-=4;let $0,$1,$2,$3,$4,$5,$6;
switch(U8[(this$0+4)]){case 0:
(U16[(this$0+18)>>1]=0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));
break;
case 1:
if((($0=((U16[(this$0+18)>>1]+1|0)&65535),U16[(this$0+18)>>1]=$0,$0)>30)){{f_Scene3_StartNidorinoCry_3(this$0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 2:
if(!(f_Scene3_NidorinoAnimIsRunning_3(this$0))){{(U16[(this$0+18)>>1]=0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 3:
if((($1=((U16[(this$0+18)>>1]+1|0)&65535),U16[(this$0+18)>>1]=$1,$1)>30)){{f_Scene3_PauseGengarBounce_3();
f_Scene3_StartGengarAttack_3(this$0);
(U16[(this$0+18)>>1]=0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 4:
if(U8[(this$0+6)]){{f_Scene3_StartNidorinoRecoil_3(this$0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 5:
if(!(f_Scene3_NidorinoAnimIsRunning_3(this$0))){{f_Scene3_ResumeGengarBounce_3();
(U16[(this$0+18)>>1]=0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 6:
if((($2=((U16[(this$0+18)>>1]+1|0)&65535),U16[(this$0+18)>>1]=$2,$2)>16)){{f_Scene3_StartNidorinoHop_3(S32[(this$0+24)>>2],8,12,5);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 7:
if(!(f_Scene3_NidorinoAnimIsRunning_3(this$0))){{f_Scene3_StartNidorinoHop_3(S32[(this$0+24)>>2],8,12,5);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 8:
if(!(f_Scene3_NidorinoAnimIsRunning_3(this$0))){{(U16[(this$0+18)>>1]=0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 9:
if((($3=((U16[(this$0+18)>>1]+1|0)&65535),U16[(this$0+18)>>1]=$3,$3)>20)){{f_Scene3_StartNidorinoAttack_3(this$0);
(U16[(this$0+18)>>1]=0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 10:
if(!(f_Scene3_IsGengarMidBounce_3())){{f_Scene3_PauseGengarBounce_3();
f_Scene3_CreateGengarSprite_3(this$0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 11:
f_HideBg(0);
(U16[(this$0+18)>>1]=0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));
break;
case 12:
if((($4=((U16[(this$0+18)>>1]+1|0)&65535),U16[(this$0+18)>>1]=$4,$4)===48)){f_BeginNormalPaletteFade(6,2,0,16,32767);}
if((U16[(this$0+18)>>1]>120)){{f_Scene3_NidorinoZoom_3(this$0);
f_Scene3_GengarZoom_3(this$0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));
(U16[(this$0+18)>>1]=0);}}
break;
case 13:
if((($5=((U16[(this$0+18)>>1]+1|0)&65535),U16[(this$0+18)>>1]=$5,$5)>8)){{do{{{U16[fp>>1]=32767;
do{{H.CpuSet(fp,381008,16777248);}}while(false);}}}while(false);
f_BeginNormalPaletteFade(4294967294,(-2),0,16,0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 14:
if(!((U8[380967]>>>7&1))){{(U16[(this$0+18)>>1]=0);
(U8[(this$0+4)]=((U8[(this$0+4)]+1|0)&255));}}
break;
case 15:
if((($6=((U16[(this$0+18)>>1]+1|0)&65535),U16[(this$0+18)>>1]=$6,$6)>60)){f_SetIntroCB_3(this$0,56);}
break;
default:
if((U16[131097]&256)){{f_BlendPalettes(4294901860,0,32767);
(S16[(S32[(this$0+24)>>2]+36)>>1]=0);
(S16[(S32[(this$0+24)>>2]+32)>>1]=180);
(U8[(this$0+4)]=1);
(U16[(this$0+18)>>1]=30);}}
break;}
SP=fp+4;
}
function f_Scene3_GengarZoom_3(this$0){let i$1;
(i$1=0);
for(;(i$1<4);(i$1=(i$1+1|0))){{f_StartSpriteAffineAnim(S32[((this$0+40)+(i$1<<2))>>2],1);
(S32[(S32[((this$0+40)+(i$1<<2))>>2]+28)>>2]=72);
f_SetSpriteMatrixAnchor(S32[((this$0+40)+(i$1<<2))>>2],U8[((i$1<<1)+2203224)],U8[(((i$1<<1)+2203224)+1)]);}}
}
function f_SetSpriteMatrixAnchor(sprite$0,x$1,y$2){
(S16[((sprite$0+46)+12)>>1]=x$1);
(S16[((sprite$0+46)+14)>>1]=y$2);
(U8[(sprite$0+63)]=U8[(sprite$0+63)]&-129|(1&1)<<7);
}
function f_SpriteCB_Idle_3(sprite$0){

}
function f_StartSpriteAffineAnim(sprite$0,animNum$1){let matrixNum$2;
matrixNum$2=f_GetSpriteMatrixNum(sprite$0);
f_AffineAnimStateStartAnim(matrixNum$2,animNum$1);
(U8[(sprite$0+63)]=U8[(sprite$0+63)]&-9|(1&1)<<3);
(U8[(sprite$0+63)]=U8[(sprite$0+63)]&-33|(0&1)<<5);
}
function f_AffineAnimStateStartAnim(matrixNum$0,animNum$1){
(U8[(Math.imul(matrixNum$0,10)+388080)]=animNum$1);
(U8[(Math.imul(matrixNum$0,10)+388081)]=0);
(U8[(Math.imul(matrixNum$0,10)+388082)]=0);
(U8[(Math.imul(matrixNum$0,10)+388083)]=0);
(S16[(Math.imul(matrixNum$0,10)+388084)>>1]=256);
(S16[(Math.imul(matrixNum$0,10)+388086)>>1]=256);
(U16[(Math.imul(matrixNum$0,10)+388088)>>1]=0);
}
function f_Scene3_NidorinoZoom_3(this$0){let $0,$1;
($0=S32[(this$0+24)>>2],S16[($0+32)>>1]=((S16[($0+32)>>1]+S16[(S32[(this$0+24)>>2]+36)>>1]|0)<<16>>16));
($1=S32[(this$0+24)>>2],S16[($1+34)>>1]=((S16[($1+34)>>1]+S16[(S32[(this$0+24)>>2]+38)>>1]|0)<<16>>16));
f_SetSpriteMatrixAnchor(S32[(this$0+24)>>2],0,42);
(S32[(S32[(this$0+24)>>2]+28)>>2]=37);
f_StartSpriteAffineAnim(S32[(this$0+24)>>2],1);
}
function f_Scene3_CreateGengarSprite_3(this$0){let i$1,x$2,y$3,spriteId$4;
(i$1=0);
for(;(i$1<4);(i$1=(i$1+1|0))){{x$2=(Math.imul((i$1&1),48)+49|0);
y$3=(Math.imul((i$1/2|0),64)+72|0);
spriteId$4=(f_CreateSpriteUnchecked(2203232,(x$2<<16>>16),(y$3<<16>>16),8)&255);
if((spriteId$4!==64)){{f_StartSpriteAnim((Math.imul(spriteId$4,72)+383120),(i$1&255));
(S32[((this$0+40)+(i$1<<2))>>2]=(Math.imul(spriteId$4,72)+383120));
if((i$1&1)){(U8[(S32[((this$0+40)+(i$1<<2))>>2]+1)]=U8[(S32[((this$0+40)+(i$1<<2))>>2]+1)]&-193|(2&3)<<6);}
f_Scene3_CalcCenterToCornerVec_3(S32[((this$0+40)+(i$1<<2))>>2]);}}}}
}
function f_Scene3_CalcCenterToCornerVec_3(sprite$0){
f_CalcCenterToCornerVec(sprite$0,(U8[(sprite$0+1)]>>>6&3),(U8[(sprite$0+3)]>>>6&3),(U8[(sprite$0+1)]&3));
}
function f_Scene3_IsGengarMidBounce_3(){let taskId$0;
taskId$0=f_FindTaskIdByFunc(69);
{const r=(S16[((Math.imul(taskId$0,40)+389436)+4)>>1]&255);return r;}
}
function f_Scene3_StartNidorinoAttack_3(ptr$0){let $0;
(S16[(S32[(ptr$0+24)>>2]+46)>>1]=0);
(S16[((S32[(ptr$0+24)>>2]+46)+2)>>1]=0);
(S16[((S32[(ptr$0+24)>>2]+46)+4)>>1]=0);
(S16[((S32[(ptr$0+24)>>2]+46)+6)>>1]=0);
(S16[((S32[(ptr$0+24)>>2]+46)+8)>>1]=0);
(S16[((S32[(ptr$0+24)>>2]+46)+10)>>1]=0);
($0=S32[(ptr$0+24)>>2],S16[($0+32)>>1]=((S16[($0+32)>>1]+S16[(S32[(ptr$0+24)>>2]+36)>>1]|0)<<16>>16));
(S16[(S32[(ptr$0+24)>>2]+36)>>1]=0);
(U16[197494]=40);
(U16[197496]=3);
(U16[197498]=4);
(S16[((S32[(ptr$0+24)>>2]+46)+14)>>1]=36);
f_StartSpriteAnim(S32[(ptr$0+24)>>2],2);
(S32[(S32[(ptr$0+24)>>2]+28)>>2]=73);
}
function f_SpriteCB_NidorinoAttack_3(sprite$0){let $0,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10;
switch(S16[(sprite$0+46)>>1]){case 0:
if((($0=(sprite$0+46),$1=((S16[($0+2)>>1]+1|0)<<16>>16),S16[($0+2)>>1]=$1,$1)&1)){{if((($2=(sprite$0+46),$3=((S16[($2+4)>>1]+1|0)<<16>>16),S16[($2+4)>>1]=$3,$3)&1)){(S16[(sprite$0+36)>>1]=((S16[(sprite$0+36)>>1]+1|0)<<16>>16));}else {(S16[(sprite$0+36)>>1]=((S16[(sprite$0+36)>>1]-1|0)<<16>>16));}}}
if((S16[((sprite$0+46)+2)>>1]>17)){{(S16[((sprite$0+46)+2)>>1]=0);
($4=(sprite$0+46),S16[$4>>1]=((S16[$4>>1]+1|0)<<16>>16));}}
break;
case 1:
if((($5=(sprite$0+46),$6=((S16[($5+2)>>1]+1|0)<<16>>16),S16[($5+2)>>1]=$6,$6)>=U16[197494])){{f_StartSpriteAnim(sprite$0,4);
(S16[((sprite$0+46)+2)>>1]=0);
(S16[((sprite$0+46)+4)>>1]=0);
($7=(sprite$0+46),S16[$7>>1]=((S16[$7>>1]+1|0)<<16>>16));}}
break;
case 2:
($8=(sprite$0+46),S16[($8+2)>>1]=((S16[($8+2)>>1]+S16[((sprite$0+46)+14)>>1]|0)<<16>>16));
(S16[(sprite$0+36)>>1]=((-(S16[((sprite$0+46)+2)>>1]>>4)|0)<<16>>16));
(S16[(sprite$0+38)>>1]=((-(Math.imul(S16[(((S16[((sprite$0+46)+2)>>1]>>4)<<1)+2203360)>>1],U16[197496])>>U16[197498])|0)<<16>>16));
($9=(sprite$0+46),S16[($9+4)>>1]=((S16[($9+4)>>1]+1|0)<<16>>16));
if((S16[((sprite$0+46)+14)>>1]>12)){($10=(sprite$0+46),S16[($10+14)>>1]=((S16[($10+14)>>1]-1|0)<<16>>16));}
if(((S16[((sprite$0+46)+2)>>1]>>4)>63)){(S32[(sprite$0+28)>>2]=37);}
break;}
}
function f_Scene3_StartNidorinoHop_3(sprite$0,time$1,targetX$2,heightShift$3){
(S16[(sprite$0+46)>>1]=0);
(S16[((sprite$0+46)+2)>>1]=(time$1<<16>>16));
(S16[((sprite$0+46)+4)>>1]=((S16[(sprite$0+36)>>1]<<4)<<16>>16));
(S16[((sprite$0+46)+6)>>1]=(((targetX$2<<4)/time$1|0)<<16>>16));
(S16[((sprite$0+46)+8)>>1]=0);
(S16[((sprite$0+46)+10)>>1]=((2048/time$1|0)<<16>>16));
(S16[((sprite$0+46)+12)>>1]=0);
(S16[((sprite$0+46)+14)>>1]=heightShift$3);
f_StartSpriteAnim(sprite$0,2);
(S32[(sprite$0+28)>>2]=74);
}
function f_SpriteCB_NidorinoHop_3(sprite$0){let $0,$1,$2,$3,$4,$5,$6,$7,$8,$9;
switch(S16[(sprite$0+46)>>1]){case 0:
if((($0=(sprite$0+46),$1=((S16[($0+12)>>1]+1|0)<<16>>16),S16[($0+12)>>1]=$1,$1)>4)){{f_StartSpriteAnim(sprite$0,3);
(S16[((sprite$0+46)+12)>>1]=0);
($2=(sprite$0+46),S16[$2>>1]=((S16[$2>>1]+1|0)<<16>>16));}}
break;
case 1:
if(($3=(sprite$0+46),$4=((S16[($3+2)>>1]-1|0)<<16>>16),S16[($3+2)>>1]=$4,$4)){{($5=(sprite$0+46),S16[($5+4)>>1]=((S16[($5+4)>>1]+S16[((sprite$0+46)+6)>>1]|0)<<16>>16));
($6=(sprite$0+46),S16[($6+8)>>1]=((S16[($6+8)>>1]+S16[((sprite$0+46)+10)>>1]|0)<<16>>16));
(S16[(sprite$0+36)>>1]=((S16[((sprite$0+46)+4)>>1]>>4)<<16>>16));
(S16[(sprite$0+38)>>1]=((-(S16[(((S16[((sprite$0+46)+8)>>1]>>4)<<1)+2203360)>>1]>>S16[((sprite$0+46)+14)>>1])|0)<<16>>16));}}else {{(S16[(sprite$0+36)>>1]=(((S16[((sprite$0+46)+4)>>1]&65535)>>4)<<16>>16));
(S16[(sprite$0+38)>>1]=0);
f_StartSpriteAnim(sprite$0,2);
if((S16[((sprite$0+46)+14)>>1]===5)){{(S32[(sprite$0+28)>>2]=37);}}else {{(S16[((sprite$0+46)+12)>>1]=0);
($7=(sprite$0+46),S16[$7>>1]=((S16[$7>>1]+1|0)<<16>>16));}}}}
break;
case 2:
if((($8=(sprite$0+46),$9=((S16[($8+12)>>1]+1|0)<<16>>16),S16[($8+12)>>1]=$9,$9)>4)){{f_StartSpriteAnim(sprite$0,0);
(S32[(sprite$0+28)>>2]=37);}}
break;}
}
function f_Scene3_ResumeGengarBounce_3(){let taskId$0;
taskId$0=f_FindTaskIdByFunc(69);
(S16[(Math.imul(taskId$0,40)+389436)>>1]=0);
}
function f_Scene3_StartNidorinoRecoil_3(ptr$0){
(U16[197500]=16);
(U16[197496]=3);
(U16[197498]=5);
(U16[197494]=0);
f_StartSpriteAnim(S32[(ptr$0+24)>>2],2);
(S16[(S32[(ptr$0+24)>>2]+46)>>1]=0);
(S16[((S32[(ptr$0+24)>>2]+46)+2)>>1]=0);
(S16[((S32[(ptr$0+24)>>2]+46)+4)>>1]=0);
(S16[((S32[(ptr$0+24)>>2]+46)+6)>>1]=0);
(S16[((S32[(ptr$0+24)>>2]+46)+8)>>1]=0);
(S16[((S32[(ptr$0+24)>>2]+46)+14)>>1]=40);
(S32[(S32[(ptr$0+24)>>2]+28)>>2]=75);
}
function f_SpriteCB_NidorinoRecoil_3(sprite$0){let $0,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16;
switch(S16[(sprite$0+46)>>1]){case 0:
if((($0=(sprite$0+46),$1=((S16[($0+2)>>1]+1|0)<<16>>16),S16[($0+2)>>1]=$1,$1)>4)){{f_StartSpriteAnim(sprite$0,3);
($2=(sprite$0+46),S16[$2>>1]=((S16[$2>>1]+1|0)<<16>>16));}}
break;
case 1:
($3=(sprite$0+46),S16[($3+4)>>1]=((S16[($3+4)>>1]+S16[((sprite$0+46)+14)>>1]|0)<<16>>16));
($4=(sprite$0+46),S16[($4+6)>>1]=((S16[($4+6)>>1]+8|0)<<16>>16));
(S16[(sprite$0+36)>>1]=((S16[((sprite$0+46)+4)>>1]>>4)<<16>>16));
(S16[(sprite$0+38)>>1]=((-(Math.imul(S16[((S16[((sprite$0+46)+6)>>1]<<1)+2203360)>>1],U16[197496])>>U16[197498])|0)<<16>>16));
($5=(sprite$0+46),S16[($5+10)>>1]=((S16[($5+10)>>1]+1|0)<<16>>16));
if((S16[((sprite$0+46)+10)>>1]>U16[197494])){{(S16[((sprite$0+46)+10)>>1]=0);
($6=(sprite$0+46),S16[($6+14)>>1]=((S16[($6+14)>>1]-1|0)<<16>>16));}}
if((($7=(sprite$0+46),$8=((S16[($7+8)>>1]+1|0)<<16>>16),S16[($7+8)>>1]=$8,$8)>15)){{f_StartSpriteAnim(sprite$0,2);
(S16[((sprite$0+46)+2)>>1]=0);
(S16[((sprite$0+46)+12)>>1]=18263);
(S16[((sprite$0+46)+14)>>1]=28);
($9=(sprite$0+46),S16[$9>>1]=((S16[$9>>1]+1|0)<<16>>16));}}
break;
case 2:
($10=(sprite$0+46),S16[($10+4)>>1]=((S16[($10+4)>>1]+S16[((sprite$0+46)+14)>>1]|0)<<16>>16));
(S16[(sprite$0+36)>>1]=((S16[((sprite$0+46)+4)>>1]>>4)<<16>>16));
if((($11=(sprite$0+46),$12=((S16[($11+2)>>1]+1|0)<<16>>16),S16[($11+2)>>1]=$12,$12)>6)){{f_CreateNidorinoRecoilDustSprites_3(((S16[(sprite$0+32)>>1]+S16[(sprite$0+36)>>1]|0)<<16>>16),((S16[(sprite$0+34)>>1]+S16[(sprite$0+38)>>1]|0)<<16>>16),S16[((sprite$0+46)+12)>>1]);
($13=(sprite$0+46),S16[($13+12)>>1]=(Math.imul(S16[($13+12)>>1],1103515245)<<16>>16));}}
if((S16[((sprite$0+46)+2)>>1]>12)){{f_StartSpriteAnim(sprite$0,0);
(S16[((sprite$0+46)+2)>>1]=0);
($14=(sprite$0+46),S16[$14>>1]=((S16[$14>>1]+1|0)<<16>>16));}}
break;
case 3:
if((($15=(sprite$0+46),$16=((S16[($15+2)>>1]+1|0)<<16>>16),S16[($15+2)>>1]=$16,$16)>16)){f_Scene3_StartNidorinoHop_3(sprite$0,U16[197500],((-S16[(sprite$0+36)>>1]|0)<<16>>16),4);}
break;}
}
function f_CreateNidorinoRecoilDustSprites_3(x$0,y$1,seed$2){let i$3,spriteId$4;
(i$3=0);
for(;(i$3<2);(i$3=(i$3+1|0))){{(spriteId$4=(f_CreateSpriteUnchecked(2204000,((x$0-22|0)<<16>>16),((y$1+24|0)<<16>>16),10)&255));
if((spriteId$4!==64)){{(S16[((Math.imul(spriteId$4,72)+383166)+6)>>1]=(((seed$2%13|0)+8|0)<<16>>16));
(S16[((Math.imul(spriteId$4,72)+383166)+8)>>1]=((seed$2%3|0)<<16>>16));
(S16[((Math.imul(spriteId$4,72)+383166)+14)>>1]=(i$3<<16>>16));
(seed$2=(Math.imul(seed$2,1103515245)<<16>>16));}}}}
}
function f_SpriteCB_RecoilDust_3(sprite$0){let data$1,$0,$1;
data$1=(sprite$0+46);
switch(S16[(sprite$0+46)>>1]){case 0:
(S16[(data$1+2)>>1]=((S16[(sprite$0+32)>>1]<<4)<<16>>16));
(S16[(data$1+4)>>1]=((S16[(sprite$0+34)>>1]<<4)<<16>>16));
($0=(sprite$0+46),S16[$0>>1]=((S16[$0>>1]+1|0)<<16>>16));
case 1:
(S16[(data$1+2)>>1]=((S16[(data$1+2)>>1]-S16[(data$1+6)>>1]|0)<<16>>16));
(S16[(data$1+4)>>1]=((S16[(data$1+4)>>1]+S16[(data$1+8)>>1]|0)<<16>>16));
(S16[(sprite$0+32)>>1]=((S16[(data$1+2)>>1]>>4)<<16>>16));
(S16[(sprite$0+34)>>1]=((S16[(data$1+4)>>1]>>4)<<16>>16));
if((U8[(sprite$0+63)]>>>4&1)){f_DestroySprite(sprite$0);}
break;}
if((($1=((S16[(data$1+14)>>1]+1|0)<<16>>16),S16[(data$1+14)>>1]=$1,$1)>1)){{(S16[(data$1+14)>>1]=0);
(U8[(sprite$0+62)]=U8[(sprite$0+62)]&-5|((((U8[(sprite$0+62)]>>>2&1)^1)&255)&1)<<2);}}
}
function f_Scene3_StartGengarAttack_3(this$0){let taskId$1;
(U8[(this$0+6)]=0);
(taskId$1=f_CreateTask(77,4));
f_SetWordTaskArg(taskId$1,5,this$0);
(S16[((Math.imul(taskId$1,40)+389436)+6)>>1]=64);
(S16[((Math.imul(taskId$1,40)+389436)+8)>>1]=(f_GetBgX(0)<<16>>16));
}
function f_GetBgX(bg$0){
if(f_IsInvalidBg(bg$0)){return (-1);}else {if(!(f_GetBgControlAttribute_13(bg$0,1))){return (-1);}else {{const r=S32[((bg$0<<4)+390640)>>2];return r;}}}
}
function f_Scene3_Task_GengarAttack_3(taskId$0){let data$1,xSub$2,ySub$3,sinIdx$4,$0,$1,$2,$3;
data$1=(Math.imul(taskId$0,40)+389436);
switch(S16[data$1>>1]){case 0:
(S16[(data$1+14)>>1]=2);
(S16[(data$1+2)>>1]=0);
(S16[(data$1+16)>>1]=6);
(S16[(data$1+18)>>1]=32);
(S16[data$1>>1]=((S16[data$1>>1]+1|0)<<16>>16));
break;
case 1:
(S16[(data$1+6)>>1]=((S16[(data$1+6)>>1]-2|0)<<16>>16));
if((($0=((S16[(data$1+2)>>1]+1|0)<<16>>16),S16[(data$1+2)>>1]=$0,$0)>15)){{(S16[(data$1+2)>>1]=0);
(S16[data$1>>1]=((S16[data$1>>1]+1|0)<<16>>16));}}
break;
case 2:
if((($1=((S16[(data$1+2)>>1]+1|0)<<16>>16),S16[(data$1+2)>>1]=$1,$1)===14)){(U8[((f_GetWordTaskArg(taskId$0,5)|0)+6)]=1);}
if((S16[(data$1+2)>>1]>15)){{(S16[(data$1+2)>>1]=0);
(S16[data$1>>1]=((S16[data$1>>1]+1|0)<<16>>16));}}
break;
case 3:
(S16[(data$1+6)>>1]=((S16[(data$1+6)>>1]+8|0)<<16>>16));
if((($2=((S16[(data$1+2)>>1]+1|0)<<16>>16),S16[(data$1+2)>>1]=$2,$2)===4)){{f_Scene3_CreateGengarSwipeSprites_3();
(S16[(data$1+16)>>1]=32);
(S16[(data$1+18)>>1]=48);
(S16[(data$1+14)>>1]=3);}}
if((S16[(data$1+2)>>1]>7)){{(S16[(data$1+2)>>1]=0);
(S16[data$1>>1]=((S16[data$1>>1]+1|0)<<16>>16));}}
break;
case 4:
(S16[(data$1+6)>>1]=((S16[(data$1+6)>>1]-8|0)<<16>>16));
if((($3=((S16[(data$1+2)>>1]+1|0)<<16>>16),S16[(data$1+2)>>1]=$3,$3)>3)){{(S16[(data$1+14)>>1]=0);
(S16[(data$1+6)>>1]=64);
(S16[(data$1+2)>>1]=0);
(S16[data$1>>1]=((S16[data$1>>1]+1|0)<<16>>16));}}
break;
case 5:
f_DestroyTask(taskId$0);
return;}
(sinIdx$4=S16[(data$1+6)>>1]);
(xSub$2=(-(Math.imul(S16[(((sinIdx$4+64|0)<<1)+2203360)>>1],S16[(data$1+18)>>1])>>8)|0));
(ySub$3=(S16[(data$1+16)>>1]-(Math.imul(S16[((sinIdx$4<<1)+2203360)>>1],S16[(data$1+16)>>1])>>8)|0));
f_Scene3_ApplyGengarAnim_3(S16[(data$1+14)>>1],xSub$2,ySub$3,S16[(data$1+8)>>1]);
}
function f_Scene3_ApplyGengarAnim_3(frame$0,xSub$1,ySub$2,xBase$3){
f_ChangeBgY(0,((frame$0<<15)+126976|0),0);
f_ChangeBgX(0,xBase$3,0);
f_ChangeBgX(0,(xSub$1<<8),2);
f_ChangeBgY(0,(ySub$2<<8),2);
}
function f_Scene3_CreateGengarSwipeSprites_3(){let spriteId$0;
spriteId$0=(f_CreateSprite(2204064,132,78,6)&255);
(spriteId$0=(f_CreateSpriteUnchecked(2204064,132,118,6)&255));
if((spriteId$0!==64)){{(U8[(Math.imul(spriteId$0,72)+383121)]=U8[(Math.imul(spriteId$0,72)+383121)]&-193|(1&3)<<6);
(U8[(Math.imul(spriteId$0,72)+383123)]=U8[(Math.imul(spriteId$0,72)+383123)]&-193|(2&3)<<6);
f_Scene3_CalcCenterToCornerVec_3((Math.imul(spriteId$0,72)+383120));
f_StartSpriteAnim((Math.imul(spriteId$0,72)+383120),1);}}
}
function f_SpriteCB_GengarSwipe_3(sprite$0){
(U8[(sprite$0+62)]=U8[(sprite$0+62)]&-5|((((U8[(sprite$0+62)]>>>2&1)^1)&255)&1)<<2);
if((U8[(sprite$0+63)]>>>4&1)){f_DestroySprite(sprite$0);}
}
function f_Scene3_PauseGengarBounce_3(){let taskId$0;
taskId$0=f_FindTaskIdByFunc(69);
(S16[(Math.imul(taskId$0,40)+389436)>>1]=1);
}
function f_Scene3_NidorinoAnimIsRunning_3(ptr$0){
{const r=(((S32[(S32[(ptr$0+24)>>2]+28)>>2]===37)?0:1)&255);return r;}
}
function f_Scene3_StartNidorinoCry_3(ptr$0){
f_StartSpriteAnim(S32[(ptr$0+24)>>2],2);
(S16[(S32[(ptr$0+24)>>2]+46)>>1]=0);
(S16[((S32[(ptr$0+24)>>2]+46)+2)>>1]=0);
(S16[(S32[(ptr$0+24)>>2]+38)>>1]=3);
(S32[(S32[(ptr$0+24)>>2]+28)>>2]=79);
}
function f_SpriteCB_NidorinoCry_3(sprite$0){let $0,$1,$2,$3,$4,$5,$6,$7;
switch(S16[(sprite$0+46)>>1]){case 0:
if((($0=(sprite$0+46),$1=((S16[($0+2)>>1]+1|0)<<16>>16),S16[($0+2)>>1]=$1,$1)>8)){{f_StartSpriteAnim(sprite$0,1);
(S16[(sprite$0+38)>>1]=0);
($2=(sprite$0+46),S16[$2>>1]=((S16[$2>>1]+1|0)<<16>>16));}}
break;
case 1:
f_PlayCry_ByMode(33,63,1);
(S16[((sprite$0+46)+2)>>1]=0);
($3=(sprite$0+46),S16[$3>>1]=((S16[$3>>1]+1|0)<<16>>16));
break;
case 2:
if((($4=(sprite$0+46),$5=((S16[($4+4)>>1]+1|0)<<16>>16),S16[($4+4)>>1]=$5,$5)>1)){{(S16[((sprite$0+46)+4)>>1]=0);
(S16[(sprite$0+38)>>1]=(((S16[(sprite$0+38)>>1]===0)?1:0)<<16>>16));}}
if((($6=(sprite$0+46),$7=((S16[($6+2)>>1]+1|0)<<16>>16),S16[($6+2)>>1]=$7,$7)>48)){{f_StartSpriteAnim(sprite$0,0);
(S16[(sprite$0+38)>>1]=0);
(S32[(sprite$0+28)>>2]=37);}}
break;}
}
function f_PlayCry_ByMode(species$0,pan$1,mode$2){
H.JsCry(species$0,pan$1,mode$2);
}
function f_Scene3_IsNidorinoEntering_3(ptr$0){
{const r=(((S32[(S32[(ptr$0+24)>>2]+28)>>2]===80)?1:0)>>>0);return r;}
}
function f_Scene3_SpriteCB_NidorinoEnter_3(sprite$0){let $0,$1,$2,$3;
if((($0=(sprite$0+46),$1=((S16[($0+8)>>1]+1|0)<<16>>16),S16[($0+8)>>1]=$1,$1)>=40)){{if((S16[((sprite$0+46)+2)>>1]>1)){($2=(sprite$0+46),S16[($2+2)>>1]=((S16[($2+2)>>1]-1|0)<<16>>16));}}}
($3=(sprite$0+46),S16[$3>>1]=((S16[$3>>1]+S16[((sprite$0+46)+2)>>1]|0)<<16>>16));
(S16[(sprite$0+32)>>1]=((S16[(sprite$0+46)>>1]>>4)<<16>>16));
if((S16[(sprite$0+32)>>1]>=S16[((sprite$0+46)+6)>>1])){{(S16[(sprite$0+32)>>1]=S16[((sprite$0+46)+6)>>1]);
(S32[(sprite$0+28)>>2]=37);}}
}
function f_Scene3_CreateGrassSprite_3(this$0){let spriteId$1;
spriteId$1=(f_CreateSpriteUnchecked(2204136,296,112,7)&255);
if((spriteId$1!==64)){{(S32[(this$0+36)>>2]=(Math.imul(spriteId$1,72)+383120));
(S32[(S32[(this$0+36)>>2]+28)>>2]=81);}}else {(S32[(this$0+36)>>2]=0);}
}
function f_SpriteCB_Grass_3(sprite$0){let data$1,$0;
data$1=(sprite$0+46);
switch(S16[data$1>>1]){case 0:
(S16[(data$1+2)>>1]=((S16[(sprite$0+32)>>1]<<5)<<16>>16));
(S16[(data$1+4)>>1]=160);
(S16[data$1>>1]=((S16[data$1>>1]+1|0)<<16>>16));
case 1:
(S16[(data$1+2)>>1]=((S16[(data$1+2)>>1]-S16[(data$1+4)>>1]|0)<<16>>16));
(S16[(sprite$0+32)>>1]=((S16[(data$1+2)>>1]>>5)<<16>>16));
if((S16[(sprite$0+32)>>1]<=52)){{f_Scene3_SlowBgScroll_3();
(S16[data$1>>1]=((S16[data$1>>1]+1|0)<<16>>16));}}
break;
case 2:
(S16[(data$1+2)>>1]=((S16[(data$1+2)>>1]-32|0)<<16>>16));
(S16[(sprite$0+32)>>1]=((S16[(data$1+2)>>1]>>5)<<16>>16));
if((S16[(sprite$0+32)>>1]<=(-32))){{(U8[(sprite$0+62)]=U8[(sprite$0+62)]&-5|(1&1)<<2);
($0=(sprite$0+46),S16[$0>>1]=((S16[$0>>1]+1|0)<<16>>16));
f_DestroySprite(sprite$0);}}
break;}
}
function f_Scene3_SlowBgScroll_3(){let taskId$0;
taskId$0=f_FindTaskIdByFunc(82);
(S16[(Math.imul(taskId$0,40)+389436)>>1]=1);
}
function f_Scene3_Task_BgScroll_3(taskId$0){
if(!(S16[(Math.imul(taskId$0,40)+389436)>>1])){f_ChangeBgX(1,1024,2);}else {f_ChangeBgX(1,32,2);}
}
function f_Scene3_StartBgScroll_3(){
f_CreateTask(82,0);
}
function f_Scene3_Task_GengarEnter_3(taskId$0){let data$1,$0;
data$1=(Math.imul(taskId$0,40)+389436);
switch(S16[data$1>>1]){case 0:
(S16[(data$1+2)>>1]=1024);
(S16[data$1>>1]=((S16[data$1>>1]+1|0)<<16>>16));
case 1:
if(!!((($0=((S16[(data$1+4)>>1]+1|0)<<16>>16),S16[(data$1+4)>>1]=$0,$0)>=40)&&(S16[(data$1+2)>>1]>16))){(S16[(data$1+2)>>1]=((S16[(data$1+2)>>1]-16|0)<<16>>16));}
(U32[98751]=(f_ChangeBgX(0,S16[(data$1+2)>>1],1)>>>0));
if((U32[98751]>=32768)){f_ClearGpuRegBits(0,8192);}
if((U32[98751]>=61184)){{f_ChangeBgX(0,61184,0);
f_DestroyTask(taskId$0);}}
break;}
}
function f_Scene3_StartNidorinoEntrance_3(sprite$0,xStart$1,x1$2,time$3){
(S16[(sprite$0+46)>>1]=((xStart$1<<4)<<16>>16));
(S16[((sprite$0+46)+2)>>1]=((((x1$2-xStart$1|0)<<4)/time$3|0)<<16>>16));
(S16[((sprite$0+46)+4)>>1]=(time$3<<16>>16));
(S16[((sprite$0+46)+6)>>1]=x1$2);
(S16[((sprite$0+46)+8)>>1]=0);
(S16[(sprite$0+32)>>1]=xStart$1);
(S16[(sprite$0+34)>>1]=100);
(S32[(sprite$0+28)>>2]=80);
}
function f_Scene3_CreateNidorinoSprite_3(this$0){let spriteId$1;
spriteId$1=(f_CreateSprite(2204204,0,0,9)&255);
(S32[(this$0+24)>>2]=(Math.imul(spriteId$1,72)+383120));
}
function f_Scene3_Task_GengarBounce_3(taskId$0){let data$1,$0;
data$1=(Math.imul(taskId$0,40)+389436);
if(!(S16[data$1>>1])){{if((($0=((S16[(data$1+2)>>1]+1|0)<<16>>16),S16[(data$1+2)>>1]=$0,$0)>=30)){{(S16[(data$1+2)>>1]=0);
(S16[(data$1+4)>>1]=((S16[(data$1+4)>>1]^1)<<16>>16));
f_ChangeBgY(0,((S16[(data$1+4)>>1]<<15)+126976|0),0);}}}}
}
function f_Scene2_Task_PanMons_3(taskId$0){
f_ChangeBgY(2,32,1);
f_ChangeBgY(1,36,2);
}
function f_Scene2_DestroyMonSprites_3(this$0){
if((S32[(this$0+28)>>2]!==0)){f_DestroySprite(S32[(this$0+28)>>2]);}
if((S32[(this$0+32)>>2]!==0)){f_DestroySprite(S32[(this$0+32)>>2]);}
}
function f_Scene2_CreateMonSprites_3(this$0){let spriteId$1;
(S32[(this$0+28)>>2]=0);
(S32[(this$0+32)>>2]=0);
(spriteId$1=(f_CreateSpriteUnchecked(2204304,168,80,11)&255));
if((spriteId$1!==64)){(S32[(this$0+32)>>2]=(Math.imul(spriteId$1,72)+383120));}
(spriteId$1=(f_CreateSpriteUnchecked(2204336,72,80,12)&255));
if((spriteId$1!==64)){(S32[(this$0+28)>>2]=(Math.imul(spriteId$1,72)+383120));}
}
function f_Scene2_Task_PanForest_3(taskId$0){
f_ChangeBgX(3,224,2);
f_ChangeBgX(0,272,1);
}
function f_Scene1_StartGrassScrolling_3(){let taskId$0;
taskId$0=f_FindTaskIdByFunc(63);
(S16[((Math.imul(taskId$0,40)+389436)+4)>>1]=1);
}
function f_Scene1_Task_BgZoom_3(taskId$0){let data$1,$0;
data$1=(Math.imul(taskId$0,40)+389436);
if((($0=((S16[data$1>>1]+1|0)<<16>>16),S16[data$1>>1]=$0,$0)>3)){{(S16[data$1>>1]=0);
if((S16[(data$1+2)>>1]<2)){(S16[(data$1+2)>>1]=((S16[(data$1+2)>>1]+1|0)<<16>>16));}
f_ChangeBgY(1,(S16[(data$1+2)>>1]<<15),0);}}
}
function f_Scene1_Task_AnimateGrass_3(taskId$0){let data$1,$0,$1;
data$1=(Math.imul(taskId$0,40)+389436);
if((($0=((S16[data$1>>1]+1|0)<<16>>16),S16[data$1>>1]=$0,$0)>5)){{(S16[data$1>>1]=0);
if((($1=((S16[(data$1+2)>>1]+1|0)<<16>>16),S16[(data$1+2)>>1]=$1,$1)>=3)){(S16[(data$1+2)>>1]=0);}
f_ChangeBgY(0,(S16[(data$1+2)>>1]<<15),0);}}
if(S16[(data$1+4)>>1]){{(S16[(data$1+6)>>1]=((S16[(data$1+6)>>1]+288|0)<<16>>16));
f_ChangeBgY(0,S16[(data$1+6)>>1],2);}}
}
function f_LoadFightSceneSpriteGraphics_3(){let i$0;
(i$0=0);
for(;((i$0>>>0)<7);(i$0=(i$0+1|0))){f_LoadCompressedSpriteSheet(((i$0<<3)+2204376));}
f_LoadSpritePalettes(2204432);
}
function f_GFScene_CreatePresentsSprite_3(){let i$0,$0;
(i$0=0);
for(;(i$0<2);(i$0=(i$0+1|0))){($0=Math.imul(f_CreateSprite(2230208,((104+Math.imul(32,i$0)|0)<<16>>16),108,5),72),U16[($0+383124)>>1]=U16[($0+383124)>>1]&-1024|((((U16[($0+383124)>>1]&1023)+Math.imul(i$0,4)|0)&65535)&1023)<<0);}
}
function f_GFScene_CreateLogoSprite_3(){let spriteId$0;
spriteId$0=(f_CreateSprite(2230248,120,70,4)&255);
{const r=(Math.imul(spriteId$0,72)+383120);return r;}
}
function f_IsBlendTaskActive(){
{const r=f_FuncIsActiveTask(83);return r;}
}
function f_Task_SmoothBlendLayers_23(taskId$0){let data$1,$0;
data$1=(Math.imul(taskId$0,40)+389436);
if((S16[(data$1+16)>>1]!==0)){{if((S16[(data$1+12)>>1]===0)){{(S16[data$1>>1]=((S16[data$1>>1]+S16[(data$1+8)>>1]|0)<<16>>16));
(S16[(data$1+12)>>1]=1);}}else {{if((($0=((S16[(data$1+16)>>1]-1|0)<<16>>16),S16[(data$1+16)>>1]=$0,$0)!==0)){{(S16[(data$1+2)>>1]=((S16[(data$1+2)>>1]+S16[(data$1+10)>>1]|0)<<16>>16));}}else {{(S16[data$1>>1]=((S16[(data$1+4)>>1]<<8)<<16>>16));
(S16[(data$1+2)>>1]=((S16[(data$1+6)>>1]<<8)<<16>>16));}}
(S16[(data$1+12)>>1]=0);}}
f_SetGpuReg(82,(((S16[(data$1+2)>>1]&(-256))|((S16[data$1>>1]&65535)>>8))&65535));
if((S16[(data$1+16)>>1]===0)){f_DestroyTask(taskId$0);}}}
}
function f_StartBlendTask(eva_start$0,evb_start$1,eva_end$2,evb_end$3,ev_step$4,priority$5){let taskId$6;
taskId$6=f_CreateTask(83,priority$5);
(S16[(Math.imul(taskId$6,40)+389436)>>1]=((eva_start$0<<8)<<16>>16));
(S16[((Math.imul(taskId$6,40)+389436)+2)>>1]=((evb_start$1<<8)<<16>>16));
(S16[((Math.imul(taskId$6,40)+389436)+4)>>1]=eva_end$2);
(S16[((Math.imul(taskId$6,40)+389436)+6)>>1]=evb_end$3);
(S16[((Math.imul(taskId$6,40)+389436)+8)>>1]=((Math.imul((eva_end$2-eva_start$0|0),256)/ev_step$4|0)<<16>>16));
(S16[((Math.imul(taskId$6,40)+389436)+10)>>1]=((Math.imul((evb_end$3-evb_start$1|0),256)/ev_step$4|0)<<16>>16));
(S16[((Math.imul(taskId$6,40)+389436)+16)>>1]=ev_step$4);
f_SetGpuReg(82,(((evb_start$1<<8)|eva_start$0)&65535));
}
function f_GFScene_StartNameSparklesBig_3(){
f_CreateTask(84,2);
}
function f_GFScene_Task_NameSparklesBig_3(taskId$0){let data$1,i$2,$0,$1;
data$1=(Math.imul(taskId$0,40)+389436);
if((S16[data$1>>1]===0)){{(i$2=(S16[(data$1+2)>>1]&255));
(S16[(data$1+2)>>1]=((S16[(data$1+2)>>1]+4|0)<<16>>16));
if(((S16[(data$1+2)>>1]>>>0)>=9)){(S16[(data$1+2)>>1]=(((S16[(data$1+2)>>1]>>>0)-9>>>0)<<16>>16));}
f_CreateSprite(2230324,S16[((i$2<<2)+2230288)>>1],S16[((i$2<<2)+2230290)>>1],3);
if((($0=((S16[(data$1+4)>>1]+1|0)<<16>>16),S16[(data$1+4)>>1]=$0,$0)>=9)){f_DestroyTask(taskId$0);}}}
if((($1=((S16[data$1>>1]+1|0)<<16>>16),S16[data$1>>1]=$1,$1)>9)){(S16[data$1>>1]=0);}
}
function f_SpriteCB_SparklesBig_3(sprite$0){
if((U8[(sprite$0+63)]>>>4&1)){f_DestroySprite(sprite$0);}
}
function f_GFScene_StartNameSparklesSmall_3(){
f_CreateTask(86,1);
}
function f_GFScene_Task_NameSparklesSmall_3(taskId$0){let data$1,i$2,spriteId$3,$0,$1;
data$1=(Math.imul(taskId$0,40)+389436);
(S16[(data$1+4)>>1]=((S16[(data$1+4)>>1]+1|0)<<16>>16));
(S16[(data$1+6)>>1]=((S16[(data$1+6)>>1]+1|0)<<16>>16));
if((S16[(data$1+4)>>1]>6)){{(S16[(data$1+4)>>1]=0);
(i$2=(S16[data$1>>1]&255));
(spriteId$3=(f_CreateSprite(2230388,S16[((i$2<<2)+2230288)>>1],S16[((i$2<<2)+2230290)>>1],2)&255));
f_StartSpriteAnim((Math.imul(spriteId$3,72)+383120),1);
(S32[(Math.imul(spriteId$3,72)+383148)>>2]=87);
(S16[((Math.imul(spriteId$3,72)+383166)+2)>>1]=((S16[((i$2<<2)+2230290)>>1]<<4)<<16>>16));
(S16[((Math.imul(spriteId$3,72)+383166)+4)>>1]=120);
(S16[((Math.imul(spriteId$3,72)+383166)+6)>>1]=S16[(data$1+2)>>1]);
if((S16[((Math.imul(spriteId$3,72)+383166)+6)>>1]<0)){(S16[((Math.imul(spriteId$3,72)+383166)+6)>>1]=1);}
if(((($0=((S16[data$1>>1]+1|0)<<16>>16),S16[data$1>>1]=$0,$0)>>>0)>=9)){{if((($1=((S16[(data$1+2)>>1]+1|0)<<16>>16),S16[(data$1+2)>>1]=$1,$1)>1)){f_DestroyTask(taskId$0);}else {(S16[data$1>>1]=0);}}}}}
}
function f_SpriteCB_SparklesSmall_Name_3(sprite$0){let $0,$1,$2,$3,$4;
if(S16[((sprite$0+46)+4)>>1]){{($0=(sprite$0+46),S16[($0+4)>>1]=((S16[($0+4)>>1]-1|0)<<16>>16));
($1=(sprite$0+46),S16[($1+2)>>1]=((S16[($1+2)>>1]+1|0)<<16>>16));
(S16[(sprite$0+34)>>1]=((S16[((sprite$0+46)+2)>>1]>>4)<<16>>16));
if((S16[(sprite$0+34)>>1]>86)){{(S16[(sprite$0+34)>>1]=74);
(S16[((sprite$0+46)+2)>>1]=1184);}}
if((U8[(sprite$0+63)]>>>4&1)){{if((S16[(sprite$0+46)>>1]===0)){{(S16[(sprite$0+32)>>1]=((S16[(sprite$0+32)>>1]+26|0)<<16>>16));
if((S16[(sprite$0+32)>>1]>188)){{(S16[(sprite$0+32)>>1]=((376-S16[(sprite$0+32)>>1]|0)<<16>>16));
(S16[(sprite$0+46)>>1]=1);}}}}else {{(S16[(sprite$0+32)>>1]=((S16[(sprite$0+32)>>1]-26|0)<<16>>16));
if((S16[(sprite$0+32)>>1]<52)){{(S16[(sprite$0+32)>>1]=((104-S16[(sprite$0+32)>>1]|0)<<16>>16));
(S16[(sprite$0+46)>>1]=0);}}}}
f_StartSpriteAnim(sprite$0,1);}}}}else {{if(S16[((sprite$0+46)+6)>>1]){f_DestroySprite(sprite$0);}
if((U8[(sprite$0+63)]>>>4&1)){f_StartSpriteAnim(sprite$0,0);}
($2=(sprite$0+46),S16[($2+2)>>1]=((S16[($2+2)>>1]+4|0)<<16>>16));
(S16[(sprite$0+34)>>1]=((S16[((sprite$0+46)+2)>>1]>>4)<<16>>16));
if((($3=(sprite$0+46),$4=((S16[($3+8)>>1]+1|0)<<16>>16),S16[($3+8)>>1]=$4,$4)>50)){f_DestroySprite(sprite$0);}}}
}
function f_SpriteCB_SparklesSmall_Star_3(sprite$0){let $0,$1,$2,$3,$4,$5;
($0=(sprite$0+46),S16[$0>>1]=((S16[$0>>1]+S16[((sprite$0+46)+4)>>1]|0)<<16>>16));
($1=(sprite$0+46),S16[($1+2)>>1]=((S16[($1+2)>>1]+S16[((sprite$0+46)+6)>>1]|0)<<16>>16));
($2=(sprite$0+46),S16[($2+10)>>1]=((S16[($2+10)>>1]+($3=(sprite$0+46),$4=((S16[($3+8)>>1]+1|0)<<16>>16),S16[($3+8)>>1]=$4,$4)|0)<<16>>16));
($5=(sprite$0+46),S16[($5+14)>>1]=((S16[($5+14)>>1]+1|0)<<16>>16));
(S16[(sprite$0+32)>>1]=(((S16[(sprite$0+46)>>1]&65535)>>U16[197504])<<16>>16));
(S16[(sprite$0+34)>>1]=((S16[((sprite$0+46)+2)>>1]>>U16[197506])<<16>>16));
if(!!(U16[197508]&&(S16[((sprite$0+46)+6)>>1]<0))){(S16[(sprite$0+38)>>1]=((S16[((sprite$0+46)+10)>>1]>>U16[197508])<<16>>16));}
if((S16[((sprite$0+46)+14)>>1]>U16[197510])){{(U8[(sprite$0+62)]=U8[(sprite$0+62)]&-5|((!((U8[(sprite$0+62)]>>>2&1))?1:0)&1)<<2);
if((S16[((sprite$0+46)+14)>>1]>U16[197512])){f_DestroySprite(sprite$0);}}}
if(!!(((S16[(sprite$0+34)>>1]+S16[(sprite$0+38)>>1]|0)<0)||((S16[(sprite$0+34)>>1]+S16[(sprite$0+38)>>1]|0)>160))){f_DestroySprite(sprite$0);}
}
function f_GFScene_LoadGfxCreateStar_3(){let i$0,spriteId$1;
(i$0=0);
for(;((i$0>>>0)<5);(i$0=(i$0+1|0))){f_LoadCompressedSpriteSheet(((i$0<<3)+2230476));}
f_LoadSpritePalettes(2230516);
(U16[197514]=96);
(U16[197516]=16);
(U16[197518]=7);
(U16[197520]=8);
(U16[197510]=90);
(U16[197512]=120);
(U16[197522]=1);
(U16[197524]=1);
(U16[197504]=5);
(U16[197506]=5);
if((U32[98763]===0)){(U32[98763]=354128453);}
(spriteId$1=(f_CreateSpriteUnchecked(2230548,248,55,0)&255));
if((spriteId$1!==64)){{(S16[(Math.imul(spriteId$1,72)+383166)>>1]=3968);
(S16[((Math.imul(spriteId$1,72)+383166)+2)>>1]=880);
(S16[((Math.imul(spriteId$1,72)+383166)+4)>>1]=(U16[197514]<<16>>16));
(S16[((Math.imul(spriteId$1,72)+383166)+6)>>1]=(U16[197516]<<16>>16));
f_StoreWordInTwoHalfwords(((Math.imul(spriteId$1,72)+383166)+12),U32[98763]);}}
}
function f_StoreWordInTwoHalfwords(h$0,w$1){
(U16[h$0>>1]=(w$1&65535));
(U16[(h$0+2)>>1]=((w$1>>>16)&65535));
}
function f_SpriteCB_Star_3(sprite$0){const fp=SP-=4;let $0,$1,$2,$3;
($0=(sprite$0+46),S16[$0>>1]=((S16[$0>>1]-S16[((sprite$0+46)+4)>>1]|0)<<16>>16));
($1=(sprite$0+46),S16[($1+2)>>1]=((S16[($1+2)>>1]+S16[((sprite$0+46)+6)>>1]|0)<<16>>16));
($2=(sprite$0+46),S16[($2+8)>>1]=((S16[($2+8)>>1]+48|0)<<16>>16));
(S16[(sprite$0+32)>>1]=((S16[(sprite$0+46)>>1]>>4)<<16>>16));
(S16[(sprite$0+34)>>1]=((S16[((sprite$0+46)+2)>>1]>>4)<<16>>16));
(S16[(sprite$0+38)>>1]=((S16[((((S16[((sprite$0+46)+8)>>1]>>4)+64|0)<<1)+2203360)>>1]>>5)<<16>>16));
($3=(sprite$0+46),S16[($3+10)>>1]=((S16[($3+10)>>1]+1|0)<<16>>16));
if((S16[((sprite$0+46)+10)>>1]%U16[197520]|0)){{f_LoadWordFromTwoHalfwords(((sprite$0+46)+12),fp);
(U32[fp>>2]=((Math.imul(1103515245,U32[fp>>2])>>>0)+24691>>>0));
f_StoreWordInTwoHalfwords(((sprite$0+46)+12),U32[fp>>2]);
(U32[fp>>2]=(U32[fp>>2]>>>16));
f_GFScene_CreateStarSparkle_3(S16[(sprite$0+32)>>1],((S16[(sprite$0+34)>>1]+S16[(sprite$0+38)>>1]|0)<<16>>16),(U32[fp>>2]&65535));}}
if((S16[(sprite$0+32)>>1]<(-8))){f_DestroySprite(sprite$0);}
SP=fp+4;
}
function f_GFScene_CreateStarSparkle_3(x$0,y$1,random$2){let spriteId$3,xMod$4,yMod$5,$0;
xMod$4=(((random$2&U16[197518])+2|0)<<16>>16);
yMod$5=S16[197528];
if((($0=((S16[197528]+1|0)<<16>>16),S16[197528]=$0,$0)>3)){(S16[197528]=(-3));}
(x$0=((x$0+xMod$4|0)<<16>>16));
(y$1=((y$1+yMod$5|0)<<16>>16));
if(!!((x$0>0)&&(x$0<240))){{(spriteId$3=(f_CreateSpriteUnchecked(2230388,x$0,y$1,1)&255));
if((spriteId$3!==64)){{(S16[(Math.imul(spriteId$3,72)+383166)>>1]=((x$0<<U16[197504])<<16>>16));
(S16[((Math.imul(spriteId$3,72)+383166)+2)>>1]=((y$1<<U16[197506])<<16>>16));
(S16[((Math.imul(spriteId$3,72)+383166)+4)>>1]=(Math.imul(U16[197522],xMod$4)<<16>>16));
(S16[((Math.imul(spriteId$3,72)+383166)+6)>>1]=(Math.imul(U16[197524],yMod$5)<<16>>16));}}}}
}
function f_LoadWordFromTwoHalfwords(h$0,w$1){
(U32[w$1>>2]=((U16[h$0>>1]|((U16[(h$0+2)>>1]<<16>>16)<<16))>>>0));
}
function f_CopyWindowToVram(windowId$0,mode$1){const fp=SP-=12;let windowSize$3;
copy(fp+0,(Math.imul(windowId$0,12)+395060),12);
windowSize$3=(Math.imul(32,Math.imul(U8[(fp+3)],U8[(fp+4)]))&65535);
switch(mode$1){case 1:
f_CopyBgTilemapBufferToVram(U8[fp]);
break;
case 2:
f_LoadBgTiles(U8[fp],S32[(fp+8)>>2],windowSize$3,U16[(fp+6)>>1]);
break;
case 3:
f_LoadBgTiles(U8[fp],S32[(fp+8)>>2],windowSize$3,U16[(fp+6)>>1]);
f_CopyBgTilemapBufferToVram(U8[fp]);
break;}
SP=fp+12;
}
function f_CopyBgTilemapBufferToVram(bg$0){let sizeToLoad$1;
if(!!(!(f_IsInvalidBg(bg$0))&&!(f_IsTileMapOutsideWram(bg$0)))){{switch(f_GetBgType_13(bg$0)){case 0:
(sizeToLoad$1=(Math.imul(f_GetBgMetricTextMode(bg$0,0),2048)&65535));
break;
case 1:
(sizeToLoad$1=((Math.imul(f_GetBgMetricAffineMode(bg$0,0),256)>>>0)&65535));
break;
default:
(sizeToLoad$1=0);
break;}
f_LoadBgVram(bg$0,S32[((bg$0<<4)+390636)>>2],sizeToLoad$1,0,2,0,0);}}
}
function f_GetBgMetricAffineMode(bg$0,whichMetric$1){let screenSize$2;
screenSize$2=(f_GetBgControlAttribute_13(bg$0,4)&255);
switch(whichMetric$1){case 0:
switch(screenSize$2){case 0:
return 1;
case 1:
return 4;
case 2:
return 16;
case 3:
return 64;}
break;
case 1:
case 2:
{const r=((16<<screenSize$2)>>>0);return r;}}
return 0;
}
function f_GetBgMetricTextMode(bg$0,whichMetric$1){let screenSize$2;
screenSize$2=(f_GetBgControlAttribute_13(bg$0,4)&255);
switch(whichMetric$1){case 0:
switch(screenSize$2){case 0:
return 1;
case 1:
case 2:
return 2;
case 3:
return 4;}
break;
case 1:
switch(screenSize$2){case 0:
return 1;
case 1:
return 2;
case 2:
return 1;
case 3:
return 2;}
break;
case 2:
switch(screenSize$2){case 0:
case 1:
return 1;
case 2:
case 3:
return 2;}
break;}
return 0;
}
function f_GetBgType_13(bg$0){let mode$1;
mode$1=f_GetBgMode();
switch(bg$0){case 0:
case 1:
switch(mode$1){case 0:
case 1:
return 0;}
break;
case 2:
switch(mode$1){case 0:
return 0;
case 1:
case 2:
return 1;}
break;
case 3:
switch(mode$1){case 0:
return 0;
case 2:
return 1;}
break;}
return 65535;
}
function f_IsTileMapOutsideWram(bg$0){
if((S32[((bg$0<<4)+390636)>>2]>50364416)){return 1;}else {if((S32[((bg$0<<4)+390636)>>2]===0)){return 1;}else {return 0;}}
}
function f_PutWindowTilemap(windowId$0){const fp=SP-=12;
copy(fp+0,(Math.imul(windowId$0,12)+395060),12);
f_WriteSequenceToBgTilemapBuffer(U8[fp],((f_GetBgAttribute(U8[fp],10)+U16[(fp+6)>>1]|0)&65535),U8[(fp+1)],U8[(fp+2)],U8[(fp+3)],U8[(fp+4)],U8[(fp+5)],1);
SP=fp+12;
}
function f_GetBgAttribute(bg$0,attributeId$1){
switch(attributeId$1){case 1:
{const r=f_GetBgControlAttribute_13(bg$0,2);return r;}
case 2:
{const r=f_GetBgControlAttribute_13(bg$0,3);return r;}
case 3:
{const r=f_GetBgControlAttribute_13(bg$0,4);return r;}
case 4:
{const r=f_GetBgControlAttribute_13(bg$0,5);return r;}
case 7:
{const r=f_GetBgControlAttribute_13(bg$0,6);return r;}
case 5:
{const r=f_GetBgControlAttribute_13(bg$0,7);return r;}
case 6:
{const r=f_GetBgControlAttribute_13(bg$0,8);return r;}
case 8:
switch(f_GetBgType_13(bg$0)){case 0:
{const r=(Math.imul(f_GetBgMetricTextMode(bg$0,0),2048)&65535);return r;}
case 1:
{const r=((Math.imul(f_GetBgMetricAffineMode(bg$0,0),256)>>>0)&65535);return r;}
default:
return 0;}
case 9:
{const r=(f_GetBgType_13(bg$0)&65535);return r;}
case 10:
{const r=((U16[((bg$0<<4)+390632)>>1]&1023)&65535);return r;}
default:
return 65535;}
}
function f_WriteSequenceToBgTilemapBuffer(bg$0,firstTileNum$1,x$2,y$3,width$4,height$5,paletteSlot$6,tileNumDelta$7){const fp=SP-=4;let mode$8,mode2$9,attribute$10,mode3$11,j$12,i$13,j$14,i$15;U16[fp>>1]=firstTileNum$1;
if(!!(!(f_IsInvalidBg(bg$0))&&!(f_IsTileMapOutsideWram(bg$0)))){{(attribute$10=f_GetBgControlAttribute_13(bg$0,4));
(mode$8=(Math.imul(f_GetBgMetricTextMode(bg$0,1),32)&65535));
(mode2$9=(Math.imul(f_GetBgMetricTextMode(bg$0,2),32)&65535));
switch(f_GetBgType_13(bg$0)){case 0:
j$12=y$3;
for(;(j$12<((y$3+height$5|0)>>>0));(j$12=(j$12+1>>>0))){{i$13=x$2;
for(;(i$13<((x$2+width$4|0)>>>0));(i$13=(i$13+1>>>0))){{f_CopyTileMapEntry(fp,(S32[((bg$0<<4)+390636)>>2]+((f_GetTileMapIndexFromCoords((i$13|0),(j$12|0),attribute$10,mode$8,mode2$9)&65535)<<1)),paletteSlot$6,0,0);
(U16[fp>>1]=(((U16[fp>>1]&64512)+((U16[fp>>1]+tileNumDelta$7|0)&1023)|0)&65535));}}}}
break;
case 1:
(mode3$11=(f_GetBgMetricAffineMode(bg$0,1)&65535));
j$14=y$3;
for(;(j$14<((y$3+height$5|0)>>>0));(j$14=(j$14+1>>>0))){{i$15=x$2;
for(;(i$15<((x$2+width$4|0)>>>0));(i$15=(i$15+1>>>0))){{(U8[(S32[((bg$0<<4)+390636)>>2]+((Math.imul(j$14,mode3$11)>>>0)+i$15>>>0))]=(U16[fp>>1]&255));
(U16[fp>>1]=(((U16[fp>>1]&64512)+((U16[fp>>1]+tileNumDelta$7|0)&1023)|0)&65535));}}}}
break;}}}
SP=fp+4;
}
function f_GetTileMapIndexFromCoords(x$0,y$1,screenSize$2,screenWidth$3,screenHeight$4){
(x$0=((((x$0>>>0)&(screenWidth$3-1>>>0))>>>0)|0));
(y$1=((((y$1>>>0)&(screenHeight$4-1>>>0))>>>0)|0));
switch(screenSize$2){case 0:
case 2:
break;
case 3:
if((y$1>=32)){(y$1=(y$1+32|0));}
case 1:
if((x$0>=32)){{(x$0=(x$0-32|0));
(y$1=(y$1+32|0));}}
break;}
{const r=((Math.imul(y$1,32)+x$0|0)>>>0);return r;}
}
function f_CopyTileMapEntry(src$0,dest$1,palette1$2,tileOffset$3,palette2$4){let var$5;
switch(palette1$2){case 0:
case 1:
case 2:
case 3:
case 4:
case 5:
case 6:
case 7:
case 8:
case 9:
case 10:
case 11:
case 12:
case 13:
case 14:
case 15:
(var$5=((((U16[src$0>>1]+tileOffset$3|0)&4095)+((palette1$2+palette2$4|0)<<12)|0)&65535));
break;
case 16:
(var$5=U16[dest$1>>1]);
(var$5=((var$5&64512)&65535));
(var$5=((var$5+(palette2$4<<12)|0)&65535));
(var$5=((var$5|((U16[src$0>>1]+tileOffset$3|0)&1023))&65535));
break;
default:
case 17:
(var$5=(((U16[src$0>>1]+tileOffset$3|0)+(palette2$4<<12)|0)&65535));
break;}
(U16[dest$1>>1]=var$5);
}
function f_BlitBitmapToWindow(windowId$0,pixels$1,x$2,y$3,width$4,height$5){
f_BlitBitmapRectToWindow(windowId$0,pixels$1,0,0,width$4,height$5,x$2,y$3,width$4,height$5);
}
function f_BlitBitmapRectToWindow(windowId$0,pixels$1,srcX$2,srcY$3,srcWidth$4,srcHeight$5,destX$6,destY$7,rectWidth$8,rectHeight$9){const fp=SP-=16;
(S32[fp>>2]=pixels$1);
(U16[(fp+4)>>1]=U16[(fp+4)>>1]&-65536|(srcWidth$4&65535)<<0);
(U16[(fp+6)>>1]=U16[(fp+6)>>1]&-65536|((srcHeight$5&65535)&65535)<<0);
(S32[(fp+8)>>2]=S32[(Math.imul(windowId$0,12)+395068)>>2]);
(U16[(fp+12)>>1]=U16[(fp+12)>>1]&-65536|((Math.imul(8,U8[(Math.imul(windowId$0,12)+395063)])&65535)&65535)<<0);
(U16[(fp+14)>>1]=U16[(fp+14)>>1]&-65536|((Math.imul(8,U8[(Math.imul(windowId$0,12)+395064)])&65535)&65535)<<0);
f_BlitBitmapRect4Bit(fp,(fp+8),srcX$2,srcY$3,destX$6,destY$7,rectWidth$8,rectHeight$9,0);
SP=fp+16;
}
function f_BlitBitmapRect4Bit(src$0,dst$1,srcX$2,srcY$3,dstX$4,dstY$5,width$6,height$7,colorKey$8){let xEnd$9,yEnd$10,multiplierSrcY$11,multiplierDstY$12,loopSrcY$13,loopDstY$14,loopSrcX$15,loopDstX$16,pixelsSrc$17,pixelsDst$18,toOrr$19,toAnd$20,toShift$21,$0,$1,$2,$3;
if((((U16[(dst$1+4)>>1]&65535)-dstX$4|0)<width$6)){(xEnd$9=(((U16[(dst$1+4)>>1]&65535)-dstX$4|0)+srcX$2|0));}else {(xEnd$9=(srcX$2+width$6|0));}
if((((U16[(dst$1+6)>>1]&65535)-dstY$5|0)<height$7)){(yEnd$10=(((U16[(dst$1+6)>>1]&65535)-dstY$5|0)+srcY$3|0));}else {(yEnd$10=(height$7+srcY$3|0));}
(multiplierSrcY$11=(((U16[(src$0+4)>>1]&65535)+((U16[(src$0+4)>>1]&65535)&7)|0)>>3));
(multiplierDstY$12=(((U16[(dst$1+4)>>1]&65535)+((U16[(dst$1+4)>>1]&65535)&7)|0)>>3));
if((colorKey$8===255)){{((loopSrcY$13=srcY$3),(loopDstY$14=dstY$5));
for(;(loopSrcY$13<yEnd$10);((loopSrcY$13=(loopSrcY$13+1|0)),($0=loopDstY$14,loopDstY$14=($0+1|0),$0))){{((loopSrcX$15=srcX$2),(loopDstX$16=dstX$4));
for(;(loopSrcX$15<xEnd$9);((loopSrcX$15=(loopSrcX$15+1|0)),($1=loopDstX$16,loopDstX$16=($1+1|0),$1))){{(pixelsSrc$17=((((S32[src$0>>2]+((loopSrcX$15>>1)&3))+((loopSrcX$15>>3)<<5))+(Math.imul((loopSrcY$13>>3),multiplierSrcY$11)<<5))+(((loopSrcY$13<<29)>>>0)>>>27)));
(pixelsDst$18=((((S32[dst$1>>2]+((loopDstX$16>>1)&3))+((loopDstX$16>>3)<<5))+(Math.imul((loopDstY$14>>3),multiplierDstY$12)<<5))+(((loopDstY$14<<29)>>>0)>>>27)));
(toOrr$19=((U8[pixelsSrc$17]>>((loopSrcX$15&1)<<2))&15));
(toShift$21=((loopDstX$16&1)<<2));
(toOrr$19=(toOrr$19<<toShift$21));
(toAnd$20=(240>>toShift$21));
(U8[pixelsDst$18]=((toOrr$19|(U8[pixelsDst$18]&toAnd$20))&255));}}}}}}else {{((loopSrcY$13=srcY$3),(loopDstY$14=dstY$5));
for(;(loopSrcY$13<yEnd$10);((loopSrcY$13=(loopSrcY$13+1|0)),($2=loopDstY$14,loopDstY$14=($2+1|0),$2))){{((loopSrcX$15=srcX$2),(loopDstX$16=dstX$4));
for(;(loopSrcX$15<xEnd$9);((loopSrcX$15=(loopSrcX$15+1|0)),($3=loopDstX$16,loopDstX$16=($3+1|0),$3))){{(pixelsSrc$17=((((S32[src$0>>2]+((loopSrcX$15>>1)&3))+((loopSrcX$15>>3)<<5))+(Math.imul((loopSrcY$13>>3),multiplierSrcY$11)<<5))+(((loopSrcY$13<<29)>>>0)>>>27)));
(pixelsDst$18=((((S32[dst$1>>2]+((loopDstX$16>>1)&3))+((loopDstX$16>>3)<<5))+(Math.imul((loopDstY$14>>3),multiplierDstY$12)<<5))+(((loopDstY$14<<29)>>>0)>>>27)));
(toOrr$19=((U8[pixelsSrc$17]>>((loopSrcX$15&1)<<2))&15));
if((toOrr$19!==colorKey$8)){{(toShift$21=((loopDstX$16&1)<<2));
(toOrr$19=(toOrr$19<<toShift$21));
(toAnd$20=(240>>toShift$21));
(U8[pixelsDst$18]=((toOrr$19|(U8[pixelsDst$18]&toAnd$20))&255));}}}}}}}}
}
function f_FillWindowPixelBuffer(windowId$0,fillValue$1){const fp=SP-=4;let fillSize$2;
fillSize$2=Math.imul(U8[(Math.imul(windowId$0,12)+395063)],U8[(Math.imul(windowId$0,12)+395064)]);
{U32[fp>>2]=(((((fillValue$1<<24)|(fillValue$1<<16))|(fillValue$1<<8))|fillValue$1)>>>0);
do{{H.CpuFastSet(fp,S32[(Math.imul(windowId$0,12)+395068)>>2],((16777216|((Math.imul(32,fillSize$2)/4|0)&2097151))>>>0));}}while(false);}
SP=fp+4;
}
function f_FillBgTilemapBufferRect(bg$0,tileNum$1,x$2,y$3,width$4,height$5,palette$6){
f_WriteSequenceToBgTilemapBuffer(bg$0,tileNum$1,x$2,y$3,width$4,height$5,palette$6,0);
}
function f_InitWindowsChecked(templates$0,staticSize$1){let terminated$2,i$3,initialized$4;
if((staticSize$1>=0)){{(terminated$2=((U8[(templates$0+((((staticSize$1>>>0)/8>>>0)-1>>>0)<<3))]===255)?1:0));}}else {{(terminated$2=0);
i$3=0;
for(;(i$3<32);(i$3=(i$3+1>>>0))){{if((U8[(templates$0+(i$3<<3))]===255)){{(terminated$2=1);
break;}}else {if(!!((4<=U8[(templates$0+(i$3<<3))])&&(U8[(templates$0+(i$3<<3))]<255))){{break;}}}}}}}
do{{if(!terminated$2){H.FatalfCrashScreen((H.__builtin_return_address(0)|0),2233212,0,0,templates$0);}}}while(false);
initialized$4=f_InitWindowsUnchecked(templates$0);
do{{if(!initialized$4){H.FatalfCrashScreen((H.__builtin_return_address(0)|0),2233263,0,0);}}}while(false);
return 1;
}
function f_InitWindowsUnchecked(templates$0){let i$1,bgTilemapBuffer$2,j$3,bgLayer$4,attrib$5,allocatedTilemapBuffer$6,allocatedBaseBlock$7;
(i$1=0);
for(;(i$1<4);(i$1=(i$1+1|0))){{(bgTilemapBuffer$2=f_GetBgTilemapBuffer((i$1>>>0)));
if((bgTilemapBuffer$2!==0)){(S32[((i$1<<2)+395444)>>2]=90);}else {(S32[((i$1<<2)+395444)>>2]=bgTilemapBuffer$2);}}}
(i$1=0);
for(;(i$1<32);(i$1=(i$1+1|0))){{copy((Math.imul(i$1,12)+395060),2233300,8);
(S32[(Math.imul(i$1,12)+395068)>>2]=0);}}
(((i$1=0),(allocatedBaseBlock$7=0)),(bgLayer$4=U8[(templates$0+(i$1<<3))]));
for(;!!((bgLayer$4!==255)&&(i$1<32));((i$1=(i$1+1|0)),(bgLayer$4=U8[(templates$0+(i$1<<3))]))){{if((U32[98671]===1)){{(allocatedBaseBlock$7=f_BgTileAllocOpUnchecked((bgLayer$4|0),0,Math.imul(U8[((templates$0+(i$1<<3))+3)],U8[((templates$0+(i$1<<3))+4)]),0));
if((allocatedBaseBlock$7===(-1))){return 0;}}}
if((S32[((bgLayer$4<<2)+395444)>>2]===0)){{(attrib$5=f_GetBgAttribute(bgLayer$4,8));
if((attrib$5!==65535)){{(allocatedTilemapBuffer$6=f_AllocZeroedUnchecked_(attrib$5,0));
if((allocatedTilemapBuffer$6===0)){{f_FreeAllWindowBuffers();
return 0;}}
(j$3=0);
for(;(j$3<attrib$5);(j$3=(j$3+1|0))){(U8[(allocatedTilemapBuffer$6+j$3)]=0);}
(S32[((bgLayer$4<<2)+395444)>>2]=allocatedTilemapBuffer$6);
f_SetBgTilemapBuffer(bgLayer$4,allocatedTilemapBuffer$6);}}}}
(allocatedTilemapBuffer$6=f_AllocZeroedUnchecked_((Math.imul(32,Math.imul(U8[((templates$0+(i$1<<3))+3)],U8[((templates$0+(i$1<<3))+4)]))&65535),0));
if((allocatedTilemapBuffer$6===0)){{if(!!((f_GetNumActiveWindowsOnBg_14(bgLayer$4)===0)&&(S32[((bgLayer$4<<2)+395444)>>2]!==90))){{f_Free(S32[((bgLayer$4<<2)+395444)>>2]);
(S32[((bgLayer$4<<2)+395444)>>2]=allocatedTilemapBuffer$6);}}
return 0;}}
(S32[(Math.imul(i$1,12)+395068)>>2]=allocatedTilemapBuffer$6);
copy((Math.imul(i$1,12)+395060),(templates$0+(i$1<<3)),8);
if((U32[98671]===1)){{(U16[(Math.imul(i$1,12)+395066)>>1]=(allocatedBaseBlock$7&65535));
f_BgTileAllocOp((bgLayer$4|0),allocatedBaseBlock$7,Math.imul(U8[((templates$0+(i$1<<3))+3)],U8[((templates$0+(i$1<<3))+4)]),1);}}}}
return 1;
}
function f_GetNumActiveWindowsOnBg_14(bgId$0){let windowsNum$1,i$2;
windowsNum$1=0;
(i$2=0);
for(;(i$2<32);(i$2=(i$2+1|0))){{if((U8[(Math.imul(i$2,12)+395060)]===bgId$0)){(windowsNum$1=(windowsNum$1+1>>>0));}}}
{const r=windowsNum$1;return r;}
}
function f_SetBgTilemapBuffer(bg$0,tilemap$1){
if(!!(!(f_IsInvalidBg(bg$0))&&f_GetBgControlAttribute_13(bg$0,1))){{(S32[((bg$0<<4)+390636)>>2]=tilemap$1);}}
}
function f_FreeAllWindowBuffers(){let i$0;
(i$0=0);
for(;(i$0<4);(i$0=(i$0+1|0))){{if(!!((S32[((i$0<<2)+395444)>>2]!==0)&&(S32[((i$0<<2)+395444)>>2]!==90))){{f_Free(S32[((i$0<<2)+395444)>>2]);
(S32[((i$0<<2)+395444)>>2]=0);}}}}
(i$0=0);
for(;(i$0<32);(i$0=(i$0+1|0))){{if((S32[(Math.imul(i$0,12)+395068)>>2]!==0)){{f_Free(S32[(Math.imul(i$0,12)+395068)>>2]);
(S32[(Math.imul(i$0,12)+395068)>>2]=0);}}}}
}
function f_AllocZeroedUnchecked_(size$0,location$1){
{const r=f_AllocZeroedInternal_19(S32[65536],size$0,location$1);return r;}
}
function f_AllocZeroedInternal_19(heapStart$0,size$1,location$2){const fp=SP-=4;let mem$3;
mem$3=f_AllocInternal_19(heapStart$0,size$1,location$2);
if((mem$3!==0)){{if(((size$1&3)>>>0)){(size$1=(Math.imul(4,((size$1/4>>>0)+1>>>0))>>>0));}
do{{{U32[fp>>2]=0;
do{{H.CpuSet(fp,mem$3,((83886080|(((size$1/4>>>0)&2097151)>>>0))>>>0));}}while(false);}}}while(false);}}
{const r=mem$3;SP=fp+4;return r;}
SP=fp+4;
}
function f_DummyWindowBgTilemap_14(){

}
function f_GetBgTilemapBuffer(bg$0){
if(f_IsInvalidBg(bg$0)){return 0;}else {if(!(f_GetBgControlAttribute_13(bg$0,1))){return 0;}else {{const r=S32[((bg$0<<4)+390636)>>2];return r;}}}
}
function f_SetIntroCB_3(ptr$0,cb$1){
(S32[ptr$0>>2]=cb$1);
(U8[(ptr$0+4)]=0);
}
function f_FillPalette(value$0,offset$1,size$2){const fp=SP-=8;
do{{{U16[fp>>1]=(value$0&65535);
do{{H.CpuSet(fp,((offset$1<<1)+380976),((16777216|(((size$2/2>>>0)&2097151)>>>0))>>>0));}}while(false);}}}while(false);
do{{{U16[(fp+4)>>1]=(value$0&65535);
do{{H.CpuSet((fp+4),((offset$1<<1)+382000),((16777216|(((size$2/2>>>0)&2097151)>>>0))>>>0));}}while(false);}}}while(false);
SP=fp+8;
}
function f_Intro_ResetGpuRegs_3(){
f_SetGpuReg(0,0);
f_SetGpuReg(80,0);
f_SetGpuReg(82,0);
f_SetGpuReg(84,0);
f_SetGpuReg(16,0);
f_SetGpuReg(18,0);
f_SetGpuReg(20,0);
f_SetGpuReg(22,0);
f_SetGpuReg(24,0);
f_SetGpuReg(26,0);
f_SetGpuReg(28,0);
f_SetGpuReg(30,0);
f_SetGpuRegBits(0,4160);
}
function f_ResetTempTileDataBuffers(){let i$0;
(i$0=0);
for(;(i$0<32);(i$0=(i$0+1|0))){(S32[((i$0<<2)+394540)>>2]=0);}
(U16[197268]=0);
}
function f_ResetSerial(){

}
function f_SerialCB(){

}
function f_GameCubeMultiBoot_Quit(){

}
function f_GameCubeMultiBoot_ExecuteProgram(pStruct$0){

}
function f_GameCubeMultiBoot_Main(pStruct$0){

}
function f_GameCubeMultiBoot_Init(pStruct$0){

}
function f_SerialCB_CopyrightScreen_3(){
f_GameCubeMultiBoot_HandleSerialInterrupt(394944);
}
function f_GameCubeMultiBoot_HandleSerialInterrupt(pStruct$0){

}
function f_SetSerialCallback(callback$0){
(S32[65543]=callback$0);
}
function f_VBlankCB_Copyright_3(){
f_LoadOam();
f_ProcessSpriteCopyRequests();
f_TransferPlttBuffer();
}
function f_EnableInterrupts(mask$0){

}
function f_ScanlineEffect_Stop(){
(U8[390089]=0);
H.HostDmaStop(0);
if((U8[390090]!==255)){{f_DestroyTask(U8[390090]);
(U8[390090]=255);}}
}
function f_LoadCopyrightGraphics_3(charBase$0,screenBase$1,palOffset$2){
H.DecompressDataWithHeaderVram(2233308,(charBase$0+65536));
H.DecompressDataWithHeaderVram(2234556,(screenBase$1+65536));
f_LoadPalette(2236604,palOffset$2,32);
}
function f_SetMainCallback2(callback$0){
(S32[65538]=callback$0);
(U8[263228]=0);
}
function f_StartCredits_1(gender$0){const fp=SP-=4;
(U8[(S32[559159]+8)]=(gender$0&255));
f_ResetBgsAndClearDma3BusyFlags(0);
f_InitBgsFromTemplates(0,2236640,4);
do{{{U32[fp>>2]=0;
do{{H.CpuSet(fp,395460,83886592);}}while(false);}}}while(false);
f_SetBgTilemapBuffer(0,395460);
f_InitWindowsChecked(2236656,8);
f_ResetPaletteFade();
f_SetGpuReg(0,4160);
f_ShowBg(0);
f_SetVBlankCallback(91);
f_CB2_StartCreditsSequence();
SP=fp+4;
}
function f_CB2_StartCreditsSequence(){
(S32[99377]=f_AllocZeroed_(30,0));
f_ResetTasks();
(U8[(S32[99377]+2)]=255);
(U8[(S32[99377]+29)]=0);
f_ResetSpriteData();
f_SetMainCallback2(92);
}
function f_CB2_Credits_5(){let $0;
switch(f_RollCredits_5()){case 0:
f_RunTasks();
f_AnimateSprites();
f_BuildOamBuffer();
f_UpdatePaletteFade();
break;
case 1:
if((U8[(S32[99377]+29)]&1)){{f_Overworld_CreditsMainCB();}}else {{f_RunTasks();
f_AnimateSprites();
f_BuildOamBuffer();
f_UpdatePaletteFade();}}
($0=S32[99377],U8[($0+29)]=((U8[($0+29)]+1|0)&255));
break;
case 2:
f_FlagClear(16384);
(U8[397512]=0);
f_Free(S32[99377]);
H.SoftReset(255);}
}
function f_FlagClear(id$0){
return 0;
}
function f_Overworld_CreditsMainCB(){
f_RunTasks();
f_AnimateSprites();
f_CameraUpdateNoObjectRefresh();
f_UpdateCameraPanning();
f_BuildOamBuffer();
f_UpdatePaletteFade();
f_UpdateTilesetAnimations();
f_DoScheduledBgTilemapCopiesToVram();
}
function f_DoScheduledBgTilemapCopiesToVram(){
if((U8[397516]===1)){{f_CopyBgTilemapBufferToVram(0);
(U8[397516]=0);}}
if((U8[397517]===1)){{f_CopyBgTilemapBufferToVram(1);
(U8[397517]=0);}}
if((U8[397518]===1)){{f_CopyBgTilemapBufferToVram(2);
(U8[397518]=0);}}
if((U8[397519]===1)){{f_CopyBgTilemapBufferToVram(3);
(U8[397519]=0);}}
}
function f_UpdateTilesetAnimations(){let $0,$1;
f_ResetTilesetAnimBuffer_7();
if((($0=((U16[198760]+1|0)&65535),U16[198760]=$0,$0)>=U16[198762])){(U16[198760]=0);}
if((($1=((U16[198764]+1|0)&65535),U16[198764]=$1,$1)>=U16[198766])){(U16[198764]=0);}
if(S32[99384]){F[S32[99384]](U16[198760]);}
if(S32[99385]){F[S32[99385]](U16[198764]);}
}
function f_ResetTilesetAnimBuffer_7(){const fp=SP-=4;
(U8[397544]=0);
do{{{U32[fp>>2]=0;
do{{H.CpuSet(fp,397548,83886140);}}while(false);}}}while(false);
SP=fp+4;
}
function f_UpdateCameraPanning(){
if((S32[99447]!==0)){F[S32[99447]]();}
(S16[193900]=((U16[198896]-S16[198898]|0)<<16>>16));
(S16[193902]=(((U16[198900]-S16[198902]|0)-8|0)<<16>>16));
}
function f_CameraUpdateNoObjectRefresh(){let deltaX$0,deltaY$1,curMovementOffsetY$2,curMovementOffsetX$3,movementSpeedX$4,movementSpeedY$5;
if((S32[99452]!==0)){F[S32[99452]](397808);}
(movementSpeedX$4=S32[99454]);
(movementSpeedY$5=S32[99455]);
(deltaX$0=0);
(deltaY$1=0);
(curMovementOffsetX$3=S32[99456]);
(curMovementOffsetY$2=S32[99457]);
if(!!((curMovementOffsetX$3===0)&&(movementSpeedX$4!==0))){{if((movementSpeedX$4>0)){(deltaX$0=1);}else {(deltaX$0=(-1));}}}
if(!!((curMovementOffsetY$2===0)&&(movementSpeedY$5!==0))){{if((movementSpeedY$5>0)){(deltaY$1=1);}else {(deltaY$1=(-1));}}}
if(!!((curMovementOffsetX$3!==0)&&(curMovementOffsetX$3===(-movementSpeedX$4|0)))){{if((movementSpeedX$4>0)){(deltaX$0=1);}else {(deltaX$0=(-1));}}}
if(!!((curMovementOffsetY$2!==0)&&(curMovementOffsetY$2===(-movementSpeedY$5|0)))){{if((movementSpeedY$5>0)){(deltaX$0=1);}else {(deltaX$0=(-1));}}}
(S32[99456]=(S32[99456]+movementSpeedX$4|0));
(S32[99456]=(S32[99456]%16|0));
(S32[99457]=(S32[99457]+movementSpeedY$5|0));
(S32[99457]=(S32[99457]%16|0));
if(!!((deltaX$0!==0)||(deltaY$1!==0))){{f_CameraMove(deltaX$0,deltaY$1);
f_AddCameraTileOffset_9(397832,(Math.imul(deltaX$0,2)>>>0),(Math.imul(deltaY$1,2)>>>0));
f_RedrawMapSlicesForCameraUpdate_9(397832,Math.imul(deltaX$0,2),Math.imul(deltaY$1,2));}}
f_AddCameraPixelOffset_9(397832,(movementSpeedX$4>>>0),(movementSpeedY$5>>>0));
}
function f_AddCameraPixelOffset_9(cameraOffset$0,xOffset$1,yOffset$2){
(U8[cameraOffset$0]=((U8[cameraOffset$0]+xOffset$1>>>0)&255));
(U8[(cameraOffset$0+1)]=((U8[(cameraOffset$0+1)]+yOffset$2>>>0)&255));
}
function f_RedrawMapSlicesForCameraUpdate_9(cameraOffset$0,x$1,y$2){let mapLayout$3;
mapLayout$3=S32[99460];
if((x$1>0)){f_RedrawMapSliceWest_9(cameraOffset$0,mapLayout$3);}
if((x$1<0)){f_RedrawMapSliceEast_9(cameraOffset$0,mapLayout$3);}
if((y$2>0)){f_RedrawMapSliceNorth_9(cameraOffset$0,mapLayout$3);}
if((y$2<0)){f_RedrawMapSliceSouth_9(cameraOffset$0,mapLayout$3);}
(U8[(cameraOffset$0+4)]=1);
}
function f_RedrawMapSliceSouth_9(cameraOffset$0,mapLayout$1){let i$2,temp$3,r7$4;
r7$4=(Math.imul(U8[(cameraOffset$0+3)],32)>>>0);
(i$2=0);
for(;(i$2<32);(i$2=((i$2+2|0)&255))){{(temp$3=((U8[(cameraOffset$0+2)]+i$2|0)&255));
if((temp$3>=32)){(temp$3=((temp$3-32|0)&255));}
f_DrawMetatileAt_9(mapLayout$1,((r7$4+temp$3>>>0)&65535),(S16[S32[559166]>>1]+(i$2/2|0)|0),S16[(S32[559166]+2)>>1]);}}
}
function f_DrawMetatileAt_9(mapLayout$0,offset$1,x$2,y$3){let metatileId$4,metatiles$5;
metatileId$4=(f_MapGridGetMetatileIdAt(x$2,y$3)&65535);
if((metatileId$4>1024)){(metatileId$4=0);}
if((metatileId$4<f_GetNumMetatilesInPrimary(mapLayout$0))){{(metatiles$5=S32[(S32[(mapLayout$0+16)>>2]+12)>>2]);}}else {{(metatiles$5=S32[(S32[(mapLayout$0+20)>>2]+12)>>2]);
(metatileId$4=((metatileId$4-f_GetNumMetatilesInPrimary(mapLayout$0)>>>0)&65535));}}
f_DrawMetatile_9(f_MapGridGetMetatileLayerTypeAt(x$2,y$3),(metatiles$5+(Math.imul(metatileId$4,8)<<1)),offset$1);
}
function f_MapGridGetMetatileLayerTypeAt(x$0,y$1){
{const r=(f_MapGridGetMetatileAttributeAt((x$0<<16>>16),(y$1<<16>>16),6)&255);return r;}
}
function f_MapGridGetMetatileAttributeAt(x$0,y$1,attributeType$2){let metatileId$3;
metatileId$3=(f_MapGridGetMetatileIdAt(x$0,y$1)&65535);
{const r=f_GetAttributeByMetatileIdAndMapLayout(metatileId$3,attributeType$2,U8[(S32[99460]+24)]);return r;}
}
function f_GetAttributeByMetatileIdAndMapLayout(metatile$0,attributeType$1,isFrlg$2){let attribute$3,attributes$4,attributes$5;
if(isFrlg$2){{const r=f_GetAttributeByMetatileIdAndMapLayoutFrlg_8(metatile$0,attributeType$1);return r;}}
if((metatile$0<f_GetNumMetatilesInPrimary(S32[99460]))){{attributes$4=S32[(S32[(S32[99460]+16)>>2]+16)>>2];
(attribute$3=U16[(attributes$4+(metatile$0<<1))>>1]);}}else {if((metatile$0<1024)){{attributes$5=S32[(S32[(S32[99460]+20)>>2]+16)>>2];
(metatile$0=((metatile$0-f_GetNumMetatilesInPrimary(S32[99460])>>>0)&65535));
(attribute$3=U16[(attributes$5+(metatile$0<<1))>>1]);}}else {{return 0;}}}
{const r=f_ExtractMetatileAttribute(attribute$3,attributeType$1,0);return r;}
}
function f_ExtractMetatileAttribute(attributes$0,attributeType$1,isFrlg$2){
if((attributeType$1>=8)){{const r=attributes$0;return r;}}
if(isFrlg$2){{const r=(((attributes$0&U32[((attributeType$1<<2)+2236668)>>2])>>>0)>>>U8[(attributeType$1+2236700)]);return r;}}
{const r=(((attributes$0&U32[((attributeType$1<<2)+2236708)>>2])>>>0)>>>U8[(attributeType$1+2236740)]);return r;}
}
function f_GetAttributeByMetatileIdAndMapLayoutFrlg_8(metatile$0,attributeType$1){let attribute$2,attributes$3,attributes$4;
if((metatile$0<f_GetNumMetatilesInPrimary(S32[99460]))){{attributes$3=S32[(S32[(S32[99460]+16)>>2]+16)>>2];
(attribute$2=U32[(attributes$3+(metatile$0<<2))>>2]);}}else {if((metatile$0<1024)){{attributes$4=S32[(S32[(S32[99460]+20)>>2]+16)>>2];
(metatile$0=((metatile$0-f_GetNumMetatilesInPrimary(S32[99460])>>>0)&65535));
(attribute$2=U32[(attributes$4+(metatile$0<<2))>>2]);}}else {{return 0;}}}
{const r=f_ExtractMetatileAttribute(attribute$2,attributeType$1,1);return r;}
}
function f_DrawMetatile_9(metatileLayerType$0,tiles$1,offset$2){
switch(metatileLayerType$0){case 2:
(U16[(S32[103388]+(offset$2<<1))>>1]=U16[tiles$1>>1]);
(U16[(S32[103388]+((offset$2+1|0)<<1))>>1]=U16[(tiles$1+2)>>1]);
(U16[(S32[103388]+((offset$2+32|0)<<1))>>1]=U16[(tiles$1+4)>>1]);
(U16[(S32[103388]+((offset$2+33|0)<<1))>>1]=U16[(tiles$1+6)>>1]);
(U16[(S32[103389]+(offset$2<<1))>>1]=0);
(U16[(S32[103389]+((offset$2+1|0)<<1))>>1]=0);
(U16[(S32[103389]+((offset$2+32|0)<<1))>>1]=0);
(U16[(S32[103389]+((offset$2+33|0)<<1))>>1]=0);
(U16[(S32[103390]+(offset$2<<1))>>1]=U16[(tiles$1+8)>>1]);
(U16[(S32[103390]+((offset$2+1|0)<<1))>>1]=U16[(tiles$1+10)>>1]);
(U16[(S32[103390]+((offset$2+32|0)<<1))>>1]=U16[(tiles$1+12)>>1]);
(U16[(S32[103390]+((offset$2+33|0)<<1))>>1]=U16[(tiles$1+14)>>1]);
break;
case 1:
(U16[(S32[103388]+(offset$2<<1))>>1]=U16[tiles$1>>1]);
(U16[(S32[103388]+((offset$2+1|0)<<1))>>1]=U16[(tiles$1+2)>>1]);
(U16[(S32[103388]+((offset$2+32|0)<<1))>>1]=U16[(tiles$1+4)>>1]);
(U16[(S32[103388]+((offset$2+33|0)<<1))>>1]=U16[(tiles$1+6)>>1]);
(U16[(S32[103389]+(offset$2<<1))>>1]=U16[(tiles$1+8)>>1]);
(U16[(S32[103389]+((offset$2+1|0)<<1))>>1]=U16[(tiles$1+10)>>1]);
(U16[(S32[103389]+((offset$2+32|0)<<1))>>1]=U16[(tiles$1+12)>>1]);
(U16[(S32[103389]+((offset$2+33|0)<<1))>>1]=U16[(tiles$1+14)>>1]);
(U16[(S32[103390]+(offset$2<<1))>>1]=0);
(U16[(S32[103390]+((offset$2+1|0)<<1))>>1]=0);
(U16[(S32[103390]+((offset$2+32|0)<<1))>>1]=0);
(U16[(S32[103390]+((offset$2+33|0)<<1))>>1]=0);
break;
case 0:
(U16[(S32[103388]+(offset$2<<1))>>1]=12308);
(U16[(S32[103388]+((offset$2+1|0)<<1))>>1]=12308);
(U16[(S32[103388]+((offset$2+32|0)<<1))>>1]=12308);
(U16[(S32[103388]+((offset$2+33|0)<<1))>>1]=12308);
(U16[(S32[103389]+(offset$2<<1))>>1]=U16[tiles$1>>1]);
(U16[(S32[103389]+((offset$2+1|0)<<1))>>1]=U16[(tiles$1+2)>>1]);
(U16[(S32[103389]+((offset$2+32|0)<<1))>>1]=U16[(tiles$1+4)>>1]);
(U16[(S32[103389]+((offset$2+33|0)<<1))>>1]=U16[(tiles$1+6)>>1]);
(U16[(S32[103390]+(offset$2<<1))>>1]=U16[(tiles$1+8)>>1]);
(U16[(S32[103390]+((offset$2+1|0)<<1))>>1]=U16[(tiles$1+10)>>1]);
(U16[(S32[103390]+((offset$2+32|0)<<1))>>1]=U16[(tiles$1+12)>>1]);
(U16[(S32[103390]+((offset$2+33|0)<<1))>>1]=U16[(tiles$1+14)>>1]);
break;}
f_ScheduleBgCopyTilemapToVram(1);
f_ScheduleBgCopyTilemapToVram(2);
f_ScheduleBgCopyTilemapToVram(3);
}
function f_ScheduleBgCopyTilemapToVram(bgId$0){
(U8[(bgId$0+397516)]=1);
}
function f_GetNumMetatilesInPrimary(mapLayout$0){
{const r=((U8[(mapLayout$0+24)]?640:512)>>>0);return r;}
}
function f_MapGridGetMetatileIdAt(x$0,y$1){let block$2;
block$2=(!!(!!(!!((x$0>=0)&&(x$0<S32[103391]))&&(y$1>=0))&&(y$1<S32[103392]))?U16[(S32[103393]+((x$0+Math.imul(S32[103391],y$1)|0)<<1))>>1]:f_GetBorderBlockAt_8(x$0,y$1));
if((block$2===1023)){{const r=((f_GetBorderBlockAt_8(x$0,y$1)&1023)>>>0);return r;}}
{const r=(((block$2&1023)>>0)>>>0);return r;}
}
function f_GetBorderBlockAt_8(x$0,y$1){let mapLayout$2,xprime$3,yprime$4,i$5;
mapLayout$2=S32[99460];
if(U8[(mapLayout$2+24)]){{(xprime$3=(x$0-7|0));
(xprime$3=(xprime$3+Math.imul(8,U8[(mapLayout$2+25)])|0));
(xprime$3=(xprime$3%U8[(mapLayout$2+25)]|0));
(yprime$4=(y$1-7|0));
(yprime$4=(yprime$4+Math.imul(8,U8[(mapLayout$2+26)])|0));
(yprime$4=(yprime$4%U8[(mapLayout$2+26)]|0));
{const r=((U16[(S32[(mapLayout$2+8)>>2]+((xprime$3+Math.imul(yprime$4,U8[(mapLayout$2+25)])|0)<<1))>>1]|3072)&65535);return r;}}}
i$5=((x$0+1|0)&1);
(i$5=(i$5+Math.imul(((y$1+1|0)&1),2)|0));
{const r=((U16[(S32[(S32[99460]+8)>>2]+(i$5<<1))>>1]|3072)&65535);return r;}
}
function f_RedrawMapSliceNorth_9(cameraOffset$0,mapLayout$1){let i$2,temp$3,r7$4;
(temp$3=((U8[(cameraOffset$0+3)]+28|0)&255));
if((temp$3>=32)){(temp$3=((temp$3-32|0)&255));}
(r7$4=(Math.imul(temp$3,32)>>>0));
(i$2=0);
for(;(i$2<32);(i$2=((i$2+2|0)&255))){{(temp$3=((U8[(cameraOffset$0+2)]+i$2|0)&255));
if((temp$3>=32)){(temp$3=((temp$3-32|0)&255));}
f_DrawMetatileAt_9(mapLayout$1,((r7$4+temp$3>>>0)&65535),(S16[S32[559166]>>1]+(i$2/2|0)|0),(S16[(S32[559166]+2)>>1]+14|0));}}
}
function f_RedrawMapSliceEast_9(cameraOffset$0,mapLayout$1){let i$2,temp$3,r6$4;
r6$4=U8[(cameraOffset$0+2)];
(i$2=0);
for(;(i$2<32);(i$2=((i$2+2|0)&255))){{(temp$3=((U8[(cameraOffset$0+3)]+i$2|0)&255));
if((temp$3>=32)){(temp$3=((temp$3-32|0)&255));}
f_DrawMetatileAt_9(mapLayout$1,(((Math.imul(temp$3,32)>>>0)+r6$4>>>0)&65535),S16[S32[559166]>>1],(S16[(S32[559166]+2)>>1]+(i$2/2|0)|0));}}
}
function f_RedrawMapSliceWest_9(cameraOffset$0,mapLayout$1){let i$2,temp$3,r5$4;
r5$4=((U8[(cameraOffset$0+2)]+28|0)&255);
if((r5$4>=32)){(r5$4=((r5$4-32|0)&255));}
(i$2=0);
for(;(i$2<32);(i$2=((i$2+2|0)&255))){{(temp$3=((U8[(cameraOffset$0+3)]+i$2|0)&255));
if((temp$3>=32)){(temp$3=((temp$3-32|0)&255));}
f_DrawMetatileAt_9(mapLayout$1,((Math.imul(temp$3,32)+r5$4|0)&65535),(S16[S32[559166]>>1]+14|0),(S16[(S32[559166]+2)>>1]+(i$2/2|0)|0));}}
}
function f_AddCameraTileOffset_9(cameraOffset$0,xOffset$1,yOffset$2){
(U8[(cameraOffset$0+2)]=((U8[(cameraOffset$0+2)]+xOffset$1>>>0)&255));
(U8[(cameraOffset$0+2)]=((U8[(cameraOffset$0+2)]%32|0)&255));
(U8[(cameraOffset$0+3)]=((U8[(cameraOffset$0+3)]+yOffset$2>>>0)&255));
(U8[(cameraOffset$0+3)]=((U8[(cameraOffset$0+3)]%32|0)&255));
}
function f_CameraMove(x$0,y$1){let direction$2,connection$3,old_x$4,old_y$5,$0,$1,$2,$3;
(U8[413576]=U8[413576]&-2|(0&1)<<0);
(direction$2=f_GetPostCameraMoveMapBorderId(x$0,y$1));
if(!!((direction$2===0)||(direction$2===(-1)))){{($0=S32[559166],S16[$0>>1]=((S16[$0>>1]+x$0|0)<<16>>16));
($1=S32[559166],S16[($1+2)>>1]=((S16[($1+2)>>1]+y$1|0)<<16>>16));}}else {{f_SaveMapView();
f_ClearMirageTowerPulseBlendEffect();
(old_x$4=S16[S32[559166]>>1]);
(old_y$5=S16[(S32[559166]+2)>>1]);
(connection$3=f_GetIncomingConnection_8(direction$2,S16[S32[559166]>>1],S16[(S32[559166]+2)>>1]));
if(!connection$3){{{const r=(U8[413576]&1);return r;}}}
f_SetPositionFromConnection_8(connection$3,direction$2,x$0,y$1);
H.LoadMapFromCameraTransition(U8[(connection$3+8)],U8[(connection$3+9)]);
(U8[413576]=U8[413576]&-2|(1&1)<<0);
(S32[103395]=(old_x$4-S16[S32[559166]>>1]|0));
(S32[103396]=(old_y$5-S16[(S32[559166]+2)>>1]|0));
($2=S32[559166],S16[$2>>1]=((S16[$2>>1]+x$0|0)<<16>>16));
($3=S32[559166],S16[($3+2)>>1]=((S16[($3+2)>>1]+y$1|0)<<16>>16));
f_MoveMapViewToBackup_8(direction$2);}}
{const r=(U8[413576]&1);return r;}
}
function f_MoveMapViewToBackup_8(direction$0){let width$1,x0$2,y0$3,x2$4,y2$5,x$6,y$7,i$8,j$9,mapView$10;
mapView$10=(S32[559166]+52);
(width$1=S32[103391]);
(i$8=0);
(j$9=0);
(x0$2=S16[S32[559166]>>1]);
(y0$3=S16[(S32[559166]+2)>>1]);
(x2$4=15);
(y2$5=14);
switch(direction$0){case 2:
(y0$3=(y0$3+1|0));
(y2$5=13);
break;
case 1:
(j$9=1);
(y2$5=13);
break;
case 3:
(x0$2=(x0$2+1|0));
(x2$4=14);
break;
case 4:
(i$8=1);
(x2$4=14);
break;
default:
break;}
(y$7=0);
for(;(y$7<y2$5);(y$7=(y$7+1|0))){{(x$6=0);
for(;(x$6<x2$4);(x$6=(x$6+1|0))){{(U16[((((x$6+x0$2|0)+Math.imul(width$1,(y$7+y0$3|0))|0)<<1)+413588)>>1]=U16[(mapView$10+(((i$8+x$6|0)+Math.imul(15,(j$9+y$7|0))|0)<<1))>>1]);}}}}
f_ClearSavedMapView_8();
}
function f_ClearSavedMapView_8(){const fp=SP-=4;
do{{{U16[fp>>1]=0;
do{{H.CpuSet(fp,(S32[559166]+52),16777472);}}while(false);}}}while(false);
SP=fp+4;
}
function f_SetPositionFromConnection_8(connection$0,direction$1,x$2,y$3){let mapHeader$4,$0,$1,$2,$3;
mapHeader$4=f_GetMapHeaderFromConnection(connection$0);
switch(direction$1){case 4:
(S16[S32[559166]>>1]=((-x$2|0)<<16>>16));
($0=S32[559166],S16[($0+2)>>1]=((S16[($0+2)>>1]-S32[(connection$0+4)>>2]|0)<<16>>16));
break;
case 3:
(S16[S32[559166]>>1]=(S32[S32[mapHeader$4>>2]>>2]<<16>>16));
($1=S32[559166],S16[($1+2)>>1]=((S16[($1+2)>>1]-S32[(connection$0+4)>>2]|0)<<16>>16));
break;
case 1:
($2=S32[559166],S16[$2>>1]=((S16[$2>>1]-S32[(connection$0+4)>>2]|0)<<16>>16));
(S16[(S32[559166]+2)>>1]=((-y$3|0)<<16>>16));
break;
case 2:
($3=S32[559166],S16[$3>>1]=((S16[$3>>1]-S32[(connection$0+4)>>2]|0)<<16>>16));
(S16[(S32[559166]+2)>>1]=(S32[(S32[mapHeader$4>>2]+4)>>2]<<16>>16));
break;
default:
0;
break;}
}
function f_GetMapHeaderFromConnection(connection$0){
{const r=H.Overworld_GetMapHeaderByGroupAndId(U8[(connection$0+8)],U8[(connection$0+9)]);return r;}
}
function f_GetIncomingConnection_8(direction$0,x$1,y$2){let count$3,i$4,connection$5,connections$6,$0;
connections$6=S32[99463];
if(!!((connections$6===0)||(S32[(connections$6+4)>>2]===0))){return 0;}
(count$3=S32[connections$6>>2]);
(connection$5=S32[(connections$6+4)>>2]);
(i$4=0);
for(;(i$4<count$3);((i$4=(i$4+1|0)),($0=connection$5,connection$5=($0+12|0),$0))){{if(!!((U8[connection$5]===direction$0)&&(f_IsPosInIncomingConnectingMap_8(direction$0,x$1,y$2,connection$5)===1))){{const r=connection$5;return r;}}}}
return 0;
}
function f_IsPosInIncomingConnectingMap_8(direction$0,x$1,y$2,connection$3){let mapHeader$4;
(mapHeader$4=f_GetMapHeaderFromConnection(connection$3));
switch(direction$0){case 1:
case 2:
{const r=f_IsCoordInIncomingConnectingMap_8(x$1,S32[S32[99460]>>2],S32[S32[mapHeader$4>>2]>>2],S32[(connection$3+4)>>2]);return r;}
case 3:
case 4:
{const r=f_IsCoordInIncomingConnectingMap_8(y$2,S32[(S32[99460]+4)>>2],S32[(S32[mapHeader$4>>2]+4)>>2],S32[(connection$3+4)>>2]);return r;}
default:
return 0;}
}
function f_IsCoordInIncomingConnectingMap_8(coord$0,srcMax$1,destMax$2,offset$3){let min$4,max$5;
if((offset$3<0)){(min$4=0);}else {(min$4=offset$3);}
if(((destMax$2+offset$3|0)<srcMax$1)){(max$5=(destMax$2+offset$3|0));}else {(max$5=srcMax$1);}
if(!!((min$4<=coord$0)&&(coord$0<=max$5))){return 1;}
return 0;
}
function f_ClearMirageTowerPulseBlendEffect(){

}
function f_SaveMapView(){let i$0,j$1,x$2,y$3,mapView$4,width$5,$0;
(mapView$4=(S32[559166]+52));
(width$5=S32[103391]);
(x$2=S16[S32[559166]>>1]);
(y$3=S16[(S32[559166]+2)>>1]);
(i$0=y$3);
for(;(i$0<(y$3+14|0));(i$0=(i$0+1|0))){{(j$1=x$2);
for(;(j$1<(x$2+15|0));(j$1=(j$1+1|0))){(U16[($0=mapView$4,mapView$4=($0+2|0),$0)>>1]=U16[(((Math.imul(width$5,i$0)+j$1|0)<<1)+413588)>>1]);}}}
}
function f_GetPostCameraMoveMapBorderId(x$0,y$1){
{const r=f_GetMapBorderIdAt(((S16[S32[559166]>>1]+7|0)+x$0|0),((S16[(S32[559166]+2)>>1]+7|0)+y$1|0));return r;}
}
function f_GetMapBorderIdAt(x$0,y$1){
if(((!!(!!(!!((x$0>=0)&&(x$0<S32[103391]))&&(y$1>=0))&&(y$1<S32[103392]))?U16[(S32[103393]+((x$0+Math.imul(S32[103391],y$1)|0)<<1))>>1]:f_GetBorderBlockAt_8(x$0,y$1))===1023)){return (-1);}
if((x$0>=(S32[103391]-8|0))){{if(!((U8[434068]>>>3&1))){return (-1);}
return 4;}}else {if((x$0<7)){{if(!((U8[434068]>>>2&1))){return (-1);}
return 3;}}else {if((y$1>=(S32[103392]-7|0))){{if(!((U8[434068]&1))){return (-1);}
return 1;}}else {if((y$1<7)){{if(!((U8[434068]>>>1&1))){return (-1);}
return 2;}}else {{return 0;}}}}}
}
function f_RollCredits_5(){const fp=SP-=16;let $0,$1,$2,$3,$4,$5,$6;
switch(U8[S32[99377]]){case 0:
f_SwitchWin1OffWin0On_5();
f_SetGpuReg(64,240);
f_SetGpuReg(68,20305);
(U8[S32[99377]]=1);
SP=fp+16;return 0;
case 1:
f_InitBgDarkenEffect_5();
f_CreateCreditsWindow_5();
f_Menu_LoadStdPalAt(240);
(U16[190743]=0);
(U16[191255]=0);
(U8[S32[99377]]=2);
SP=fp+16;return 0;
case 2:
(U16[fp>>1]=((f_GetGpuReg(68)>>8)&65535));
(U16[(fp+2)>>1]=((f_GetGpuReg(68)&255)&65535));
if((U16[fp>>1]===36)){{(U16[(S32[99377]+4)>>1]=0);
(U8[S32[99377]]=3);}}else {{(U16[fp>>1]=((U16[fp>>1]-1|0)&65535));
(U16[(fp+2)>>1]=((U16[(fp+2)>>1]+1|0)&65535));
f_SetGpuReg(68,(((U16[fp>>1]<<8)+U16[(fp+2)>>1]|0)&65535));}}
SP=fp+16;return 0;
case 3:
if(U16[(S32[99377]+4)>>1]){{($0=S32[99377],U16[($0+4)>>1]=((U16[($0+4)>>1]-1|0)&65535));
SP=fp+16;return 0;}}
f_LoadPlayerOrRivalSprite_5(0);
(U16[(S32[99377]+4)>>1]=100);
(U8[S32[99377]]=4);
SP=fp+16;return 0;
case 4:
if(U16[(S32[99377]+4)>>1]){{($1=S32[99377],U16[($1+4)>>1]=((U16[($1+4)>>1]-1|0)&65535));
SP=fp+16;return 0;}}
(U16[(S32[99377]+4)>>1]=360);
f_AddTextPrinterParameterized4(U8[(S32[99377]+10)],1,8,41,1,2,2236748,0,2236752);
(U8[S32[99377]]=5);
SP=fp+16;return 0;
case 5:
if(U16[(S32[99377]+4)>>1]){{($2=S32[99377],U16[($2+4)>>1]=((U16[($2+4)>>1]-1|0)&65535));
SP=fp+16;return 0;}}
f_DestroyCreditsWindow_5();
(U8[S32[99377]]=6);
(U16[(S32[99377]+4)>>1]=0);
(U16[(S32[99377]+6)>>1]=0);
SP=fp+16;return 0;
case 6:
if((U16[(S32[99377]+4)>>1]!==0)){{($3=S32[99377],U16[($3+4)>>1]=((U16[($3+4)>>1]-1|0)&65535));
{const r=U8[(S32[99377]+8)];SP=fp+16;return r;}}}
switch(U8[((U16[(S32[99377]+6)>>1]<<2)+2236756)]){case 0:
f_BeginNormalPaletteFade(32768,0,0,16,0);
(U8[S32[99377]]=7);
f_FillWindowPixelBuffer(U8[(S32[99377]+10)],0);
{const r=U8[(S32[99377]+8)];SP=fp+16;return r;}
case 1:
(U8[S32[99377]]=10);
(U8[(S32[99377]+9)]=U8[((U16[(S32[99377]+6)>>1]<<2)+2236757)]);
f_FadeSelectedPals(1,0,1073741823);
break;
case 2:
(U8[S32[99377]]=12);
(U8[(S32[99377]+9)]=U8[((U16[(S32[99377]+6)>>1]<<2)+2236757)]);
break;
case 3:
(U8[S32[99377]]=13);
(U8[(S32[99377]+9)]=U8[((U16[(S32[99377]+6)>>1]<<2)+2236757)]);
f_FadeScreen(1,0);
break;
case 4:
(U8[S32[99377]]=15);
(U8[(S32[99377]+9)]=U8[((U16[(S32[99377]+6)>>1]<<2)+2236757)]);
f_BeginNormalPaletteFade(4294967295,4,0,16,0);
break;
case 5:
(U8[S32[99377]]=17);
break;}
(U16[(S32[99377]+4)>>1]=U16[((U16[(S32[99377]+6)>>1]<<2)+2236758)>>1]);
($4=S32[99377],U16[($4+6)>>1]=((U16[($4+6)>>1]+1|0)&65535));
SP=fp+16;return 0;
case 7:
if((U8[380967]>>>7&1)){{const r=U8[(S32[99377]+8)];SP=fp+16;return r;}}
(U16[fp>>1]=U8[(Math.imul(U8[((U16[(S32[99377]+6)>>1]<<2)+2236757)],12)+2237028)]);
f_AddTextPrinterParameterized4(U8[(S32[99377]+10)],1,2,6,0,0,2236748,(-1),S32[(Math.imul(U8[((U16[(S32[99377]+6)>>1]<<2)+2236757)],12)+2237020)>>2]);
(U8[S32[99377]]=8);
{const r=U8[(S32[99377]+8)];SP=fp+16;return r;}
case 8:
(U16[fp>>1]=U8[(Math.imul(U8[((U16[(S32[99377]+6)>>1]<<2)+2236757)],12)+2237028)]);
f_AddTextPrinterParameterized4(U8[(S32[99377]+10)],1,8,6,0,0,2237536,(-1),S32[(Math.imul(U8[((U16[(S32[99377]+6)>>1]<<2)+2236757)],12)+2237024)>>2]);
(U8[S32[99377]]=9);
{const r=U8[(S32[99377]+8)];SP=fp+16;return r;}
case 9:
f_CopyWindowToVram(U8[(S32[99377]+10)],2);
(U16[(S32[99377]+4)>>1]=U16[((U16[(S32[99377]+6)>>1]<<2)+2236758)>>1]);
($5=S32[99377],U16[($5+6)>>1]=((U16[($5+6)>>1]+1|0)&65535));
f_BeginNormalPaletteFade(32768,0,16,0,0);
(U8[S32[99377]]=6);
{const r=U8[(S32[99377]+8)];SP=fp+16;return r;}
case 10:
if(!((U8[380967]>>>7&1))){{f_DestroyCreditsWindow_5();
(U8[(S32[99377]+1)]=0);
(U8[S32[99377]]=11);}}
SP=fp+16;return 0;
case 11:
if(f_DoOverworldMapScrollScene_5(U8[(S32[99377]+9)])){{(U8[(S32[99377]+8)]=1);
(U8[S32[99377]]=6);}}
SP=fp+16;return 0;
case 12:
if(!((U8[380967]>>>7&1))){{f_DestroyCreditsWindow_5();
(U8[(S32[99377]+1)]=0);
while(!(f_DoOverworldMapScrollScene_5(U8[(S32[99377]+9)]))){{}}
switch(U8[(S32[99377]+9)]){case 3:
default:
(U16[fp>>1]=1);
break;
case 6:
(U16[fp>>1]=2);
break;
case 9:
(U16[fp>>1]=3);
break;
case 12:
(U16[fp>>1]=4);
break;}
f_LoadPlayerOrRivalSprite_5((U16[fp>>1]&255));
(U8[(S32[99377]+8)]=1);
(U8[S32[99377]]=6);}}
SP=fp+16;return 0;
case 13:
if(!((U8[380967]>>>7&1))){{f_DestroyPlayerOrRivalSprite_5();
f_DestroyCreditsWindow_5();
(U8[(S32[99377]+1)]=0);
(U8[(S32[99377]+8)]=0);
(U8[S32[99377]]=14);}}
SP=fp+16;return 0;
case 14:
if(f_DoCreditsMonScene_5()){{(U8[S32[99377]]=6);}}
SP=fp+16;return 0;
case 15:
if(!((U8[380967]>>>7&1))){{f_DestroyCreditsWindow_5();
(U8[(S32[99377]+1)]=0);
(U8[(S32[99377]+8)]=0);
(U8[S32[99377]]=16);}}
SP=fp+16;return 0;
case 16:
if(f_DoCopyrightOrTheEndGfxScene_5()){{(U8[S32[99377]]=6);}}
SP=fp+16;return 0;
case 17:
if((U16[131097]&1)){{f_BeginNormalPaletteFade(4294967295,0,0,16,32767);
(U8[S32[99377]]=18);
SP=fp+16;return 0;}}
if(U16[(S32[99377]+4)>>1]){{($6=S32[99377],U16[($6+4)>>1]=((U16[($6+4)>>1]-1|0)&65535));}}else {{(U8[S32[99377]]=18);
f_BeginNormalPaletteFade(4294967295,0,0,16,32767);}}
SP=fp+16;return 0;
case 18:
if(!((U8[380967]>>>7&1))){f_DestroyCreditsWindow_5();}
break;}
SP=fp+16;return 2;
SP=fp+16;
}
function f_DoCopyrightOrTheEndGfxScene_5(){let $0,$1,$2;
switch(U8[(S32[99377]+1)]){case 0:
f_SetVBlankCallback(0);
f_SetHBlankCallback(0);
f_ClearGpuRegBits(0,24576);
f_SetGpuReg(72,0);
f_SetGpuReg(74,0);
f_SetGpuReg(80,0);
f_SetGpuReg(82,0);
f_SetGpuReg(84,0);
f_ResetPaletteFade();
f_ResetSpriteData();
f_ResetTasks();
f_ResetBgsAndClearDma3BusyFlags(1);
f_InitBgsFromTemplates(0,2237540,1);
f_ChangeBgX(0,0,0);
f_ChangeBgY(0,0,0);
f_DecompressAndLoadBgGfxUsingHeap(0,S32[(Math.imul(U8[(S32[99377]+9)],12)+2237552)>>2],8192,0,0);
f_DecompressAndLoadBgGfxUsingHeap(0,S32[(Math.imul(U8[(S32[99377]+9)],12)+2237556)>>2],2048,0,1);
f_LoadPalette(S32[(Math.imul(U8[(S32[99377]+9)],12)+2237560)>>2],0,512);
f_SetVBlankCallback(93);
f_EnableInterrupts(1);
($0=S32[99377],U8[($0+1)]=((U8[($0+1)]+1|0)&255));
break;
case 1:
f_CopyBgTilemapBufferToVram(0);
($1=S32[99377],U8[($1+1)]=((U8[($1+1)]+1|0)&255));
break;
case 2:
f_ShowBg(0);
if((U8[(S32[99377]+9)]!==0)){f_BeginNormalPaletteFade(4294967295,0,0,0,0);}else {f_BeginNormalPaletteFade(4294967295,0,16,0,0);}
($2=S32[99377],U8[($2+1)]=((U8[($2+1)]+1|0)&255));
break;
case 3:
if(!((U8[380967]>>>7&1))){{(U8[(S32[99377]+1)]=0);
return 1;}}
break;}
return 0;
}
function f_VBlankCB_5(){
f_LoadOam();
f_ProcessSpriteCopyRequests();
f_TransferPlttBuffer();
}
function f_DecompressAndLoadBgGfxUsingHeap(bgId$0,src$1,size$2,offset$3,mode$4){const fp=SP-=4;let ptr$6,taskId$7;
ptr$6=H.malloc_and_decompress(src$1,fp);
if(!size$2){(size$2=U32[fp>>2]);}
if(ptr$6){{taskId$7=f_CreateTask(94,0);
(S16[(Math.imul(taskId$7,40)+389436)>>1]=(f_copy_decompressed_tile_data_to_vram(bgId$0,ptr$6,(size$2&65535),offset$3,mode$4)<<16>>16));
f_SetWordTaskArg(taskId$7,1,ptr$6);}}
SP=fp+4;
}
function f_task_free_buf_after_copying_tile_data_to_vram(taskId$0){
if(!(f_CheckForSpaceForDma3Request(S16[(Math.imul(taskId$0,40)+389436)>>1]))){{f_Free((f_GetWordTaskArg(taskId$0,1)|0));
f_DestroyTask(taskId$0);}}
}
function f_DoCreditsMonScene_5(){let $0,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14;
switch(U8[(S32[99377]+1)]){case 0:
f_SetVBlankCallback(0);
f_SetHBlankCallback(0);
f_ClearGpuRegBits(0,24576);
f_SetGpuReg(72,0);
f_SetGpuReg(74,0);
f_SetGpuReg(80,0);
f_SetGpuReg(82,0);
f_SetGpuReg(84,0);
f_ResetPaletteFade();
f_ResetSpriteData();
f_ResetTasks();
f_ResetBgsAndClearDma3BusyFlags(1);
f_InitBgsFromTemplates(1,2237540,3);
f_SetBgTilemapBuffer(0,f_Alloc_(2048,0));
f_ChangeBgX(0,0,0);
f_ChangeBgY(0,0,0);
f_ChangeBgX(1,0,0);
f_ChangeBgY(1,0,0);
(U16[(S32[99377]+12)>>1]=0);
(U16[(S32[99377]+14)>>1]=0);
f_SetBgAffine(2,32768,32768,120,80,(U16[(S32[99377]+12)>>1]<<16>>16),(U16[(S32[99377]+12)>>1]<<16>>16),0);
f_DecompressAndLoadBgGfxUsingHeap(1,2244648,8192,0,0);
f_DecompressAndLoadBgGfxUsingHeap(2,2252840,8192,0,0);
f_DecompressAndLoadBgGfxUsingHeap(1,2261032,1280,0,1);
f_DecompressAndLoadBgGfxUsingHeap(2,2262312,1024,0,1);
f_LoadPalette(((U8[(S32[99377]+9)]<<5)+2263336),0,32);
f_LoadPalette(2263464,240,32);
f_LoadCreditsMonPic_5(U8[(S32[99377]+9)]);
f_SetVBlankCallback(93);
f_EnableInterrupts(1);
($0=S32[99377],U8[($0+1)]=((U8[($0+1)]+1|0)&255));
break;
case 1:
f_FillBgTilemapBufferRect(0,0,0,0,32,32,17);
f_PutWindowTilemap(0);
f_CopyBgTilemapBufferToVram(2);
f_CopyBgTilemapBufferToVram(1);
f_CopyBgTilemapBufferToVram(0);
($1=S32[99377],U8[($1+1)]=((U8[($1+1)]+1|0)&255));
break;
case 2:
f_ShowBg(2);
f_ShowBg(0);
f_BeginNormalPaletteFade(4294967295,0,16,0,0);
(U16[(S32[99377]+12)>>1]=40);
($2=S32[99377],U8[($2+1)]=((U8[($2+1)]+1|0)&255));
break;
case 3:
if((U16[(S32[99377]+12)>>1]!==0)){($3=S32[99377],U16[($3+12)>>1]=((U16[($3+12)>>1]-1|0)&65535));}else {($4=S32[99377],U8[($4+1)]=((U8[($4+1)]+1|0)&255));}
break;
case 4:
if(!((U8[380967]>>>7&1))){{(U16[(S32[99377]+12)>>1]=8);
(U16[(S32[99377]+14)>>1]=1);
($5=S32[99377],U8[($5+1)]=((U8[($5+1)]+1|0)&255));}}
break;
case 5:
if((U16[(S32[99377]+12)>>1]!==0)){($6=S32[99377],U16[($6+12)>>1]=((U16[($6+12)>>1]-1|0)&65535));}else {{if((U16[(S32[99377]+14)>>1]<3)){{f_PutWindowTilemap(U16[(S32[99377]+14)>>1]);
f_CopyBgTilemapBufferToVram(0);
(U16[(S32[99377]+12)>>1]=4);
($7=S32[99377],U16[($7+14)>>1]=((U16[($7+14)>>1]+1|0)&65535));}}else {($8=S32[99377],U8[($8+1)]=((U8[($8+1)]+1|0)&255));}}}
break;
case 6:
if((U16[(S32[99377]+12)>>1]<256)){{($9=S32[99377],U16[($9+12)>>1]=((U16[($9+12)>>1]+16|0)&65535));
f_SetBgAffine(2,32768,32768,120,80,(U16[(S32[99377]+12)>>1]<<16>>16),(U16[(S32[99377]+12)>>1]<<16>>16),0);}}else {{f_SetBgAffine(2,32768,32768,120,80,256,256,0);
(U16[(S32[99377]+12)>>1]=32);
($10=S32[99377],U8[($10+1)]=((U8[($10+1)]+1|0)&255));}}
break;
case 7:
if((U16[(S32[99377]+12)>>1]!==0)){($11=S32[99377],U16[($11+12)>>1]=((U16[($11+12)>>1]-1|0)&65535));}else {{f_HideBg(2);
f_ShowBg(1);
f_PlayCry_NormalNoDucking(f_GetCreditsMonSpecies_5(U8[(S32[99377]+9)]),0,125,10);
(U16[(S32[99377]+12)>>1]=128);
($12=S32[99377],U8[($12+1)]=((U8[($12+1)]+1|0)&255));}}
break;
case 8:
if((U16[(S32[99377]+12)>>1]!==0)){($13=S32[99377],U16[($13+12)>>1]=((U16[($13+12)>>1]-1|0)&65535));}else {{f_BeginNormalPaletteFade(4294967295,0,0,16,0);
($14=S32[99377],U8[($14+1)]=((U8[($14+1)]+1|0)&255));}}
break;
case 9:
if(!((U8[380967]>>>7&1))){{f_FreeAllWindowBuffers();
f_Free(f_GetBgTilemapBuffer(0));
(U8[(S32[99377]+1)]=0);
return 1;}}
break;}
return 0;
}
function f_GetCreditsMonSpecies_5(whichMon$0){
switch(whichMon$0){case 0:
return 6;
case 1:
return 3;
case 2:
return 9;
case 3:
return 25;
default:
return 0;}
}
function f_PlayCry_NormalNoDucking(species$0,pan$1,volume$2,priority$3){
H.JsCry(species$0,pan$1,0);
}
function f_LoadCreditsMonPic_5(whichMon$0){
switch(whichMon$0){case 0:
f_InitWindowsChecked(2263496,32);
f_FillWindowPixelBuffer(0,0);
f_CreateTrainerCardMonIconSprite(6,0,0,1,0,0,10,0);
f_CopyToWindowPixelBuffer(1,2263528,0,0);
f_CopyToWindowPixelBuffer(2,2266728,0,0);
break;
case 1:
f_InitWindowsChecked(2271720,32);
f_FillWindowPixelBuffer(0,0);
f_CreateTrainerCardMonIconSprite(3,0,0,1,0,0,10,0);
f_CopyToWindowPixelBuffer(1,2271752,0,0);
f_CopyToWindowPixelBuffer(2,2274952,0,0);
break;
case 2:
f_InitWindowsChecked(2278792,32);
f_FillWindowPixelBuffer(0,0);
f_CreateTrainerCardMonIconSprite(9,0,0,1,0,0,10,0);
f_CopyToWindowPixelBuffer(1,2278824,0,0);
f_CopyToWindowPixelBuffer(2,2282024,0,0);
break;
case 3:
f_InitWindowsChecked(2285864,32);
f_FillWindowPixelBuffer(0,0);
f_CreateTrainerCardMonIconSprite(25,0,0,1,0,0,10,0);
f_CopyToWindowPixelBuffer(1,2285896,0,0);
f_CopyToWindowPixelBuffer(2,2289096,0,0);
break;}
f_CopyWindowToVram(0,2);
f_CopyWindowToVram(1,2);
f_CopyWindowToVram(2,2);
}
function f_CopyToWindowPixelBuffer(windowId$0,src$1,size$2,tileOffset$3){
if((size$2!==0)){do{{do{{H.CpuSet(src$1,(S32[(Math.imul(windowId$0,12)+395068)>>2]+Math.imul(32,tileOffset$3)),((0|((size$2/2|0)&2097151))>>>0));}}while(false);}}while(false);}else {H.DecompressDataWithHeaderWram(src$1,(S32[(Math.imul(windowId$0,12)+395068)>>2]+Math.imul(32,tileOffset$3)));}
}
function f_CreateTrainerCardMonIconSprite(species$0,isShiny$1,personality$2,isFrontPic$3,destX$4,destY$5,paletteSlot$6,windowId$7){let pic$8,pal$9;
pic$8=((species$0===6)?2293704:((species$0===3)?2297800:((species$0===9)?2301896:2305992)));
pal$9=((species$0===6)?2310088:((species$0===3)?2310120:((species$0===9)?2310152:2310184)));
f_BlitBitmapRectToWindow(windowId$7,pic$8,0,0,64,64,destX$4,destY$5,64,64);
f_LoadPalette(pal$9,((0+Math.imul(paletteSlot$6,16)|0)>>>0),32);
return 0;
}
function f_SetBgAffine(bg$0,srcCenterX$1,srcCenterY$2,dispCenterX$3,dispCenterY$4,scaleX$5,scaleY$6,rotationAngle$7){
f_SetBgAffineInternal_13(bg$0,srcCenterX$1,srcCenterY$2,dispCenterX$3,dispCenterY$4,scaleX$5,scaleY$6,rotationAngle$7);
}
function f_SetBgAffineInternal_13(bg$0,srcCenterX$1,srcCenterY$2,dispCenterX$3,dispCenterY$4,scaleX$5,scaleY$6,rotationAngle$7){const fp=SP-=36;
switch((U16[195314]&7)){default:
case 0:
SP=fp+36;return;
case 1:
if((bg$0!==2)){SP=fp+36;return;}
break;
case 2:
if(!!((bg$0!==2)&&(bg$0!==3))){SP=fp+36;return;}
break;}
(S32[fp>>2]=srcCenterX$1);
(S32[(fp+4)>>2]=srcCenterY$2);
(S16[(fp+8)>>1]=dispCenterX$3);
(S16[(fp+10)>>1]=dispCenterY$4);
(S16[(fp+12)>>1]=scaleX$5);
(S16[(fp+14)>>1]=scaleY$6);
(U16[(fp+16)>>1]=rotationAngle$7);
H.BgAffineSet(fp,(fp+20),1);
f_SetGpuReg(32,(S16[(fp+20)>>1]&65535));
f_SetGpuReg(34,(S16[(fp+22)>>1]&65535));
f_SetGpuReg(36,(S16[(fp+24)>>1]&65535));
f_SetGpuReg(38,(S16[(fp+26)>>1]&65535));
f_SetGpuReg(32,(S16[(fp+20)>>1]&65535));
f_SetGpuReg(40,((S32[(fp+28)>>2]<<16>>16)&65535));
f_SetGpuReg(42,(((S32[(fp+28)>>2]>>16)<<16>>16)&65535));
f_SetGpuReg(44,((S32[(fp+32)>>2]<<16>>16)&65535));
f_SetGpuReg(46,(((S32[(fp+32)>>2]>>16)<<16>>16)&65535));
SP=fp+36;
}
function f_DestroyPlayerOrRivalSprite_5(){let data$0;
if((U8[(S32[99377]+2)]!==255)){{data$0=(Math.imul(U8[(S32[99377]+2)],40)+389436);
f_FreeSpriteTilesByTag(U16[(data$0+2)>>1]);
f_DestroySprite((Math.imul(U8[(data$0+1)],72)+383120));
f_FreeSpriteTilesByTag(U16[(data$0+8)>>1]);
f_DestroySprite((Math.imul(U8[(data$0+6)],72)+383120));
f_DestroyTask(U8[(S32[99377]+2)]);
(U8[(S32[99377]+2)]=255);}}
}
function f_FreeSpriteTilesByTag(tag$0){let index$1,i$2,start$3,count$4,$0;
index$1=f_IndexOfSpriteTileTag(tag$0);
if((index$1!==255)){{(start$3=U16[((index$1<<2)+390104)>>1]);
(count$4=U16[(((index$1<<2)+390104)+2)>>1]);
(i$2=start$3);
for(;(i$2<(start$3+count$4|0));(i$2=((i$2+1|0)&65535))){{($0=(i$2/8|0),U8[($0+390492)]=((U8[($0+390492)]&(~(1<<(i$2%8|0))))&255));}}
(U16[((index$1<<1)+390360)>>1]=65535);}}
}
function f_DoOverworldMapScrollScene_5(whichMon$0){let $0;
switch(U8[(S32[99377]+1)]){case 0:
f_FlagSet(16384);
(U8[397512]=2);
(U8[(S32[99377]+28)]=0);
($0=S32[99377],U8[($0+1)]=((U8[($0+1)]+1|0)&255));
case 1:
if(!(f_Overworld_DoScrollSceneForCredits((S32[99377]+28),S32[((U8[(S32[99377]+9)]<<2)+2310216)>>2]))){return 0;}
f_CreateCreditsWindow_5();
f_SetGpuReg(64,240);
f_SetGpuReg(68,9340);
f_SwitchWin1OffWin0On_5();
f_InitBgDarkenEffect_5();
f_Menu_LoadStdPalAt(240);
(U16[190743]=0);
(U16[191255]=0);
return 1;
default:
return 0;}
}
function f_Overworld_DoScrollSceneForCredits(state$0,script$1){const fp=SP-=4;let i$2;
(S32[99460]=(Math.imul(S16[(script$1+4)>>1],28)+2310580));
(S32[99463]=0);
(S16[S32[559166]>>1]=S16[(script$1+6)>>1]);
(S16[(S32[559166]+2)>>1]=S16[(script$1+8)>>1]);
(S32[108518]=(script$1+12));
f_ResetTasks();
f_ResetSpriteData();
f_ResetPaletteFade();
f_ResetBgsAndClearDma3BusyFlags(0);
f_InitBgsFromTemplates(0,2236640,4);
(S32[103390]=f_AllocZeroed_(2048,0));
(S32[103389]=f_AllocZeroed_(2048,0));
(S32[103388]=f_AllocZeroed_(2048,0));
f_SetBgTilemapBuffer(1,S32[103390]);
f_SetBgTilemapBuffer(2,S32[103389]);
f_SetBgTilemapBuffer(3,S32[103388]);
do{{{U32[fp>>2]=0;
do{{H.CpuSet(fp,395460,83886592);}}while(false);}}}while(false);
f_SetBgTilemapBuffer(0,395460);
f_InitWindowsChecked(2236656,8);
f_InitMap();
f_ResetCameraUpdateInfo();
f_ResetFieldCamera();
f_InstallCameraPanAheadCallback();
f_CopyPrimaryTilesetToVram(S32[99460]);
f_CopySecondaryTilesetToVram(S32[99460]);
while(f_FreeTempTileDataBuffersIfPossible()){f_ProcessDma3Requests();}
f_LoadMapTilesetPalettes(S32[99460]);
f_DrawWholeMapView();
f_InitTilesetAnimations();
f_SetGpuReg(76,0);
f_SetGpuReg(66,65535);
f_SetGpuReg(70,65535);
f_SetGpuReg(0,28736);
(i$2=0);
for(;(i$2<4);(i$2=(i$2+1|0))){{f_ShowBg((i$2>>>0));
f_ChangeBgX((i$2>>>0),0,0);
f_ChangeBgY((i$2>>>0),0,0);}}
f_FadeSelectedPals(0,0,1073741823);
(S32[99452]=95);
f_SetVBlankCallback(96);
SP=fp+4;return 1;
SP=fp+4;
}
function f_VBlankCB_Map_1(){
f_LoadOam();
f_ProcessSpriteCopyRequests();
f_FieldUpdateBgTilemapScroll();
f_TransferPlttBuffer();
f_TransferTilesetAnimsBuffer();
}
function f_TransferTilesetAnimsBuffer(){let i$0;
(i$0=0);
for(;(i$0<U8[397544]);(i$0=(i$0+1|0))){do{{do{{H.HostDma(3,S32[(Math.imul(i$0,12)+397548)>>2],S32[(Math.imul(i$0,12)+397552)>>2],((-2147483648)|(U16[(Math.imul(i$0,12)+397556)>>1]/2|0)));}}while(false);}}while(false);}
(U8[397544]=0);
}
function f_FieldUpdateBgTilemapScroll(){let r4$0,r5$1;
(r5$1=((U8[397832]+S16[198898]|0)>>>0));
(r4$0=(((S16[198902]+U8[397833]|0)+8|0)>>>0));
f_SetGpuReg(20,(r5$1&65535));
f_SetGpuReg(22,(r4$0&65535));
f_SetGpuReg(24,(r5$1&65535));
f_SetGpuReg(26,(r4$0&65535));
f_SetGpuReg(28,(r5$1&65535));
f_SetGpuReg(30,(r4$0&65535));
}
function f_CameraCB_Pan_1(camera$0){
(S32[(camera$0+8)>>2]=S16[S32[108518]>>1]);
(S32[(camera$0+12)>>2]=S16[(S32[108518]+2)>>1]);
}
function f_InitTilesetAnimations(){
f_ResetTilesetAnimBuffer_7();
f__InitPrimaryTilesetAnimation_7();
f__InitSecondaryTilesetAnimation_7();
}
function f__InitSecondaryTilesetAnimation_7(){
(U16[198764]=0);
(U16[198766]=0);
(S32[99385]=0);
if(!!(S32[(S32[99460]+20)>>2]&&S32[(S32[(S32[99460]+20)>>2]+20)>>2])){F[S32[(S32[(S32[99460]+20)>>2]+20)>>2]]();}
}
function f__InitPrimaryTilesetAnimation_7(){
(U16[198760]=0);
(U16[198762]=0);
(S32[99384]=0);
if(!!(S32[(S32[99460]+16)>>2]&&S32[(S32[(S32[99460]+16)>>2]+20)>>2])){F[S32[(S32[(S32[99460]+16)>>2]+20)>>2]]();}
}
function f_DrawWholeMapView(){
f_DrawWholeMapViewInternal_9(S16[S32[559166]>>1],S16[(S32[559166]+2)>>1],S32[99460]);
(U8[397836]=1);
}
function f_DrawWholeMapViewInternal_9(x$0,y$1,mapLayout$2){let i$3,j$4,r6$5,temp$6;
(i$3=0);
for(;(i$3<32);(i$3=((i$3+2|0)&255))){{(temp$6=((U8[397835]+i$3|0)&255));
if((temp$6>=32)){(temp$6=((temp$6-32|0)&255));}
(r6$5=(Math.imul(temp$6,32)>>>0));
(j$4=0);
for(;(j$4<32);(j$4=((j$4+2|0)&255))){{(temp$6=((U8[397834]+j$4|0)&255));
if((temp$6>=32)){(temp$6=((temp$6-32|0)&255));}
f_DrawMetatileAt_9(mapLayout$2,((r6$5+temp$6>>>0)&65535),(x$0+(j$4/2|0)|0),(y$1+(i$3/2|0)|0));}}}}
}
function f_LoadMapTilesetPalettes(mapLayout$0){
if(mapLayout$0){{f_LoadPrimaryTilesetPalette_8(mapLayout$0);
f_LoadSecondaryTilesetPalette(mapLayout$0,0);}}
}
function f_LoadSecondaryTilesetPalette(mapLayout$0,skipFaded$1){
f_LoadTilesetPalette_8(S32[(mapLayout$0+20)>>2],((Math.imul(f_GetNumPalsInPrimary(mapLayout$0),16)>>>0)&65535),((Math.imul((13-f_GetNumPalsInPrimary(mapLayout$0)>>>0),32)>>>0)&65535),skipFaded$1,f_GetNumPalsInPrimary(mapLayout$0));
}
function f_GetNumPalsInPrimary(mapLayout$0){
{const r=((U8[(mapLayout$0+24)]?7:6)>>>0);return r;}
}
function f_LoadTilesetPalette_8(tileset$0,destOffset$1,size$2,skipFaded$3,numPalsInPrimary$4){
if(tileset$0){{if((U8[(tileset$0+1)]===0)){{if(skipFaded$3){do{{H.CpuFastSet(S32[(tileset$0+8)>>2],((destOffset$1<<1)+380976),(((size$2/4|0)&2097151)>>>0));}}while(false);}else {f_LoadPaletteFast(S32[(tileset$0+8)>>2],destOffset$1,size$2);}
(U16[((destOffset$1<<1)+382000)>>1]=(U16[((destOffset$1<<1)+380976)>>1]=0));
f_ApplyGlobalTintToPaletteEntries_8(((destOffset$1+1|0)&65535),(((size$2-2|0)>>1)&65535));}}else {if((U8[(tileset$0+1)]===1)){{if(skipFaded$3){do{{do{{H.CpuSet((S32[(tileset$0+8)>>2]+(numPalsInPrimary$4<<5)),((destOffset$1<<1)+380976),((0|((size$2/2|0)&2097151))>>>0));}}while(false);}}while(false);}else {f_LoadPaletteFast((S32[(tileset$0+8)>>2]+(numPalsInPrimary$4<<5)),destOffset$1,size$2);}}}else {{f_LoadPalette(S32[(tileset$0+8)>>2],destOffset$1,size$2);
f_ApplyGlobalTintToPaletteEntries_8(destOffset$1,((size$2>>1)&65535));}}}}}
}
function f_ApplyGlobalTintToPaletteEntries_8(offset$0,size$1){

}
function f_LoadPrimaryTilesetPalette_8(mapLayout$0){
f_LoadTilesetPalette_8(S32[(mapLayout$0+16)>>2],0,((Math.imul(f_GetNumPalsInPrimary(mapLayout$0),32)>>>0)&65535),0,f_GetNumPalsInPrimary(mapLayout$0));
}
function f_CopySecondaryTilesetToVram(mapLayout$0){
f_CopyTilesetToVram_8(S32[(mapLayout$0+20)>>2],((1024-f_GetNumTilesInPrimary(mapLayout$0)>>>0)&65535),(f_GetNumTilesInPrimary(mapLayout$0)&65535));
}
function f_GetNumTilesInPrimary(mapLayout$0){
{const r=((U8[(mapLayout$0+24)]?640:512)>>>0);return r;}
}
function f_CopyTilesetToVram_8(tileset$0,numTiles$1,offset$2){
if(tileset$0){{if(!((U8[tileset$0]&1))){f_LoadBgTiles(2,S32[(tileset$0+4)>>2],(Math.imul(numTiles$1,32)&65535),offset$2);}else {f_DecompressAndCopyTileDataToVram(2,S32[(tileset$0+4)>>2],(Math.imul(numTiles$1,32)>>>0),offset$2,0);}}}
}
function f_CopyPrimaryTilesetToVram(mapLayout$0){
f_CopyTilesetToVram_8(S32[(mapLayout$0+16)>>2],(f_GetNumTilesInPrimary(mapLayout$0)&65535),0);
}
function f_InstallCameraPanAheadCallback(){
(S32[99447]=97);
(U8[434076]=0);
(S16[198898]=0);
(S16[198902]=32);
}
function f_CameraPanningCB_PanAhead_9(){
f_InstallCameraPanAheadCallback();
}
function f_ResetFieldCamera(){
f_ResetCameraOffset_9(397832);
}
function f_ResetCameraOffset_9(cameraOffset$0){
(U8[(cameraOffset$0+2)]=0);
(U8[(cameraOffset$0+3)]=0);
(U8[cameraOffset$0]=0);
(U8[(cameraOffset$0+1)]=0);
(U8[(cameraOffset$0+4)]=1);
}
function f_ResetCameraUpdateInfo(){
(S32[99454]=0);
(S32[99455]=0);
(S32[99456]=0);
(S32[99457]=0);
(U32[99453]=0);
(S32[99452]=0);
}
function f_InitMap(){
f_InitMapLayoutData_8(397840);
f_SetOccupiedSecretBaseEntranceMetatiles(S32[99461]);
f_RunOnLoadMapScript();
}
function f_RunOnLoadMapScript(){

}
function f_SetOccupiedSecretBaseEntranceMetatiles(events$0){

}
function f_InitMapLayoutData_8(mapHeader$0){const fp=SP-=4;let mapLayout$1;
mapLayout$1=S32[mapHeader$0>>2];
{U32[fp>>2]=67044351;
do{{H.CpuFastSet(fp,413588,16782336);}}while(false);}
(S32[103393]=413588);
(S32[103391]=(S32[mapLayout$1>>2]+15|0));
(S32[103392]=(S32[(mapLayout$1+4)>>2]+14|0));
if((Math.imul(S32[103391],S32[103392])>10240)){SP=fp+4;return;}
f_InitBackupMapLayoutData_8(S32[(mapLayout$1+12)>>2],(S32[mapLayout$1>>2]&65535),(S32[(mapLayout$1+4)>>2]&65535));
f_InitBackupMapLayoutConnections_8(mapHeader$0);
SP=fp+4;
}
function f_InitBackupMapLayoutConnections_8(mapHeader$0){let count$1,i$2,offset$3,connection$4,cMap$5,$0;
if(!(S32[(mapHeader$0+12)>>2])){return;}
(count$1=S32[S32[(mapHeader$0+12)>>2]>>2]);
(connection$4=S32[(S32[(mapHeader$0+12)>>2]+4)>>2]);
copy(434068,2310944,1);
(i$2=0);
for(;(i$2<count$1);((i$2=(i$2+1|0)),($0=connection$4,connection$4=($0+12|0),$0))){{(cMap$5=f_GetMapHeaderFromConnection(connection$4));
(offset$3=S32[(connection$4+4)>>2]);
switch(U8[connection$4]){case 1:
f_FillSouthConnection_8(mapHeader$0,cMap$5,offset$3);
(U8[434068]=U8[434068]&-2|(1&1)<<0);
break;
case 2:
f_FillNorthConnection_8(mapHeader$0,cMap$5,offset$3);
(U8[434068]=U8[434068]&-3|(1&1)<<1);
break;
case 3:
f_FillWestConnection_8(mapHeader$0,cMap$5,offset$3);
(U8[434068]=U8[434068]&-5|(1&1)<<2);
break;
case 4:
f_FillEastConnection_8(mapHeader$0,cMap$5,offset$3);
(U8[434068]=U8[434068]&-9|(1&1)<<3);
break;}}}
}
function f_FillEastConnection_8(mapHeader$0,connectedMapHeader$1,offset$2){let x$3,y$4,y2$5,height$6,cHeight$7;
if(!connectedMapHeader$1){return;}
(cHeight$7=S32[(S32[connectedMapHeader$1>>2]+4)>>2]);
(x$3=(S32[S32[mapHeader$0>>2]>>2]+7|0));
(y$4=(offset$2+7|0));
if((y$4<0)){{(y2$5=(-y$4|0));
if(((y$4+cHeight$7|0)<S32[103392])){(height$6=(y$4+cHeight$7|0));}else {(height$6=S32[103392]);}
(y$4=0);}}else {{(y2$5=0);
if(((y$4+cHeight$7|0)<S32[103392])){(height$6=cHeight$7);}else {(height$6=(S32[103392]-y$4|0));}}}
f_FillConnection_8(x$3,y$4,connectedMapHeader$1,0,y2$5,8,height$6);
}
function f_FillConnection_8(x$0,y$1,connectedMapHeader$2,x2$3,y2$4,width$5,height$6){let i$7,src$8,dest$9,mapWidth$10;
(mapWidth$10=S32[S32[connectedMapHeader$2>>2]>>2]);
(src$8=(S32[(S32[connectedMapHeader$2>>2]+12)>>2]+((Math.imul(mapWidth$10,y2$4)+x2$3|0)<<1)));
(dest$9=(S32[103393]+((Math.imul(S32[103391],y$1)+x$0|0)<<1)));
(i$7=0);
for(;(i$7<height$6);(i$7=(i$7+1|0))){{do{{do{{H.CpuSet(src$8,dest$9,((0|((Math.imul(width$5,2)/2|0)&2097151))>>>0));}}while(false);}}while(false);
(dest$9=(dest$9+Math.imul(S32[103391],2)|0));
(src$8=(src$8+Math.imul(mapWidth$10,2)|0));}}
}
function f_FillWestConnection_8(mapHeader$0,connectedMapHeader$1,offset$2){let y$3,x2$4,y2$5,height$6,cWidth$7,cHeight$8;
if(!connectedMapHeader$1){return;}
(cWidth$7=S32[S32[connectedMapHeader$1>>2]>>2]);
(cHeight$8=S32[(S32[connectedMapHeader$1>>2]+4)>>2]);
(y$3=(offset$2+7|0));
(x2$4=(cWidth$7-7|0));
if((y$3<0)){{(y2$5=(-y$3|0));
if(((y$3+cHeight$8|0)<S32[103392])){(height$6=(y$3+cHeight$8|0));}else {(height$6=S32[103392]);}
(y$3=0);}}else {{(y2$5=0);
if(((y$3+cHeight$8|0)<S32[103392])){(height$6=cHeight$8);}else {(height$6=(S32[103392]-y$3|0));}}}
f_FillConnection_8(0,y$3,connectedMapHeader$1,x2$4,y2$5,7,height$6);
}
function f_FillNorthConnection_8(mapHeader$0,connectedMapHeader$1,offset$2){let x$3,x2$4,y2$5,width$6,cWidth$7,cHeight$8;
if(!connectedMapHeader$1){return;}
(cWidth$7=S32[S32[connectedMapHeader$1>>2]>>2]);
(cHeight$8=S32[(S32[connectedMapHeader$1>>2]+4)>>2]);
(x$3=(offset$2+7|0));
(y2$5=(cHeight$8-7|0));
if((x$3<0)){{(x2$4=(-x$3|0));
(x$3=(x$3+cWidth$7|0));
if((x$3<S32[103391])){(width$6=x$3);}else {(width$6=S32[103391]);}
(x$3=0);}}else {{(x2$4=0);
if(((x$3+cWidth$7|0)<S32[103391])){(width$6=cWidth$7);}else {(width$6=(S32[103391]-x$3|0));}}}
f_FillConnection_8(x$3,0,connectedMapHeader$1,x2$4,y2$5,width$6,7);
}
function f_FillSouthConnection_8(mapHeader$0,connectedMapHeader$1,offset$2){let x$3,y$4,x2$5,width$6,cWidth$7;
if(!connectedMapHeader$1){return;}
(cWidth$7=S32[S32[connectedMapHeader$1>>2]>>2]);
(x$3=(offset$2+7|0));
(y$4=(S32[(S32[mapHeader$0>>2]+4)>>2]+7|0));
if((x$3<0)){{(x2$5=(-x$3|0));
(x$3=(x$3+cWidth$7|0));
if((x$3<S32[103391])){(width$6=x$3);}else {(width$6=S32[103391]);}
(x$3=0);}}else {{(x2$5=0);
if(((x$3+cWidth$7|0)<S32[103391])){(width$6=cWidth$7);}else {(width$6=(S32[103391]-x$3|0));}}}
f_FillConnection_8(x$3,y$4,connectedMapHeader$1,x2$5,0,width$6,7);
}
function f_InitBackupMapLayoutData_8(map$0,width$1,height$2){let dest$3,y$4;
(dest$3=S32[103393]);
(dest$3=(dest$3+Math.imul((Math.imul(S32[103391],7)+7|0),2)|0));
(y$4=0);
for(;(y$4<height$2);(y$4=(y$4+1|0))){{do{{do{{H.CpuSet(map$0,dest$3,((0|((Math.imul(width$1,2)/2|0)&2097151))>>>0));}}while(false);}}while(false);
(dest$3=(dest$3+Math.imul((width$1+15|0),2)|0));
(map$0=(map$0+Math.imul(width$1,2)|0));}}
}
function f_InitTilesetAnim_CeladonCity(){
(U16[198764]=0);
(U16[198766]=120);
(S32[99385]=99);
}
function f_TilesetAnim_CeladonCity_7(timer$0){
if(((timer$0%12|0)===0)){f_QueueAnimTiles_CeladonCity_Fountain_7(((timer$0/12|0)&65535));}
}
function f_QueueAnimTiles_CeladonCity_Fountain_7(timer$0){
f_AppendTilesetAnimToBuffer_7(S32[(((timer$0%5>>>0)<<2)+2415996)>>2],89344,256);
}
function f_AppendTilesetAnimToBuffer_7(src$0,dest$1,size$2){
if((U8[397544]<20)){{(S32[(Math.imul(U8[397544],12)+397548)>>2]=src$0);
(S32[(Math.imul(U8[397544],12)+397552)>>2]=dest$1);
(U16[(Math.imul(U8[397544],12)+397556)>>1]=size$2);
(U8[397544]=((U8[397544]+1|0)&255));}}
}
function f_InitTilesetAnim_General_Frlg(){
(U16[198760]=0);
(U16[198762]=640);
(S32[99384]=101);
}
function f_TilesetAnim_General_Frlg_7(timer$0){
if(((timer$0%8|0)===0)){f_QueueAnimTiles_General_SandWatersEdge_7(((timer$0/8|0)&65535));}
if(((timer$0%16|0)===1)){f_QueueAnimTiles_General_Water_Current_LandWatersEdge_7(((timer$0/16|0)&65535));}
if(((timer$0%16|0)===2)){f_QueueAnimTiles_General_Frlg_Flower_7(((timer$0/16|0)&65535));}
}
function f_QueueAnimTiles_General_Frlg_Flower_7(timer$0){
f_AppendTilesetAnimToBuffer_7(S32[(((timer$0%5>>>0)<<2)+2510472)>>2],81792,128);
}
function f_QueueAnimTiles_General_Water_Current_LandWatersEdge_7(timer$0){
f_AppendTilesetAnimToBuffer_7(S32[(((timer$0%8>>>0)<<2)+2511132)>>2],78848,1536);
}
function f_QueueAnimTiles_General_SandWatersEdge_7(timer$0){
f_AppendTilesetAnimToBuffer_7(S32[(((timer$0%8>>>0)<<2)+2523452)>>2],80384,576);
}
function f_FlagSet(id$0){
return 0;
}
function f_FadeScreen(mode$0,delay$1){
f_FadeSelectedPals(mode$0,delay$1,4294967295);
}
function f_FadeSelectedPals(mode$0,delay$1,palettes$2){
if((mode$0===0)){f_BeginNormalPaletteFade(palettes$2,delay$1,16,0,0);}else {f_BeginNormalPaletteFade(palettes$2,delay$1,0,16,0);}
}
function f_DestroyCreditsWindow_5(){
if(U8[(S32[99377]+11)]){{f_RemoveWindow(U8[(S32[99377]+10)]);
f_CleanupOverworldWindowsAndTilemaps();
(U8[(S32[99377]+11)]=0);}}
}
function f_CleanupOverworldWindowsAndTilemaps(){
H.JsClearText();
f_FreeAllWindowBuffers();
if((S32[103388]!==0)){do{{f_Free(S32[103388]);
(S32[103388]=0);}}while(false);}
if((S32[103389]!==0)){do{{f_Free(S32[103389]);
(S32[103389]=0);}}while(false);}
if((S32[103390]!==0)){do{{f_Free(S32[103390]);
(S32[103390]=0);}}while(false);}
}
function f_RemoveWindow(windowId$0){let bgLayer$1;
bgLayer$1=U8[(Math.imul(windowId$0,12)+395060)];
if((U32[98671]===1)){f_BgTileAllocOp((bgLayer$1|0),U16[(Math.imul(windowId$0,12)+395066)>>1],Math.imul(U8[(Math.imul(windowId$0,12)+395063)],U8[(Math.imul(windowId$0,12)+395064)]),2);}
copy((Math.imul(windowId$0,12)+395060),2233300,8);
if((f_GetNumActiveWindowsOnBg_14(bgLayer$1)===0)){{if((S32[((bgLayer$1<<2)+395444)>>2]!==90)){{f_Free(S32[((bgLayer$1<<2)+395444)>>2]);
(S32[((bgLayer$1<<2)+395444)>>2]=0);}}}}
if((S32[(Math.imul(windowId$0,12)+395068)>>2]!==0)){{f_Free(S32[(Math.imul(windowId$0,12)+395068)>>2]);
(S32[(Math.imul(windowId$0,12)+395068)>>2]=0);}}
}
function f_AddTextPrinterParameterized4(windowId$0,fontId$1,left$2,top$3,letterSpacing$4,lineSpacing$5,color$6,speed$7,str$8){
if((left$2!==8)){H.JsClearText();}
H.JsText(((U8[str$8]|(U8[(str$8+1)]<<8))>>>0),left$2,((32+top$3|0)>>>0),U8[(color$6+1)]);
}
function f_LoadPlayerOrRivalSprite_5(whichScene$0){const fp=SP-=40;let taskId$1,data$2,x$3,y$4;
if((U8[(S32[99377]+2)]===255)){{(taskId$1=f_CreateTask(102,0));
(data$2=(Math.imul(taskId$1,40)+389436));
(U8[(S32[99377]+2)]=taskId$1);
switch(U16[((Math.imul(whichScene$0,6)+2528432)+4)>>1]){default:
case 0:
(x$3=208);
(y$4=80);
break;
case 1:
(x$3=272);
(y$4=80);
break;
case 2:
(x$3=208);
(y$4=160);
break;}
(U8[data$2]=(U16[((Math.imul(whichScene$0,6)+2528432)+4)>>1]&255));
(U16[(data$2+2)>>1]=8192);
(U16[(data$2+4)>>1]=65535);
switch(U16[(Math.imul(whichScene$0,6)+2528432)>>1]){case 0:
if((U8[(S32[559159]+8)]===0)){{(S32[(fp+32)>>2]=2528464);
(U16[(fp+36)>>1]=12288);
(U16[(fp+38)>>1]=U16[(data$2+2)>>1]);
f_LoadCompressedSpriteSheet((fp+32));
f_LoadPalette(2540752,496,32);}}else {{(S32[(fp+32)>>2]=2540784);
(U16[(fp+36)>>1]=12288);
(U16[(fp+38)>>1]=U16[(data$2+2)>>1]);
f_LoadCompressedSpriteSheet((fp+32));
f_LoadPalette(2553072,496,32);}}
break;
case 1:
(S32[(fp+32)>>2]=2553104);
(U16[(fp+36)>>1]=12288);
(U16[(fp+38)>>1]=U16[(data$2+2)>>1]);
f_LoadCompressedSpriteSheet((fp+32));
f_LoadPalette(2565392,496,32);
break;}
copy(fp,2565424,32);
(U16[fp>>1]=U16[(data$2+2)>>1]);
(U8[(data$2+1)]=(f_CreateSprite(fp,(x$3<<16>>16),(y$4<<16>>16),0)&255));
(U8[(Math.imul(U8[(data$2+1)],72)+383125)]=U8[(Math.imul(U8[(data$2+1)],72)+383125)]&-241|(15&15)<<4);
(U8[(Math.imul(U8[(data$2+1)],72)+383187)]=0);
(U16[(data$2+8)>>1]=8193);
(U16[(data$2+10)>>1]=65535);
switch(U16[((Math.imul(whichScene$0,6)+2528432)+2)>>1]){case 0:
(S32[(fp+32)>>2]=2565456);
(U16[(fp+36)>>1]=12288);
(U16[(fp+38)>>1]=U16[(data$2+8)>>1]);
f_LoadCompressedSpriteSheet((fp+32));
f_LoadPalette(2573648,480,32);
copy(fp,2573680,32);
break;
case 1:
(S32[(fp+32)>>2]=2565456);
(U16[(fp+36)>>1]=12288);
(U16[(fp+38)>>1]=U16[(data$2+8)>>1]);
f_LoadCompressedSpriteSheet((fp+32));
f_LoadPalette(2573648,480,32);
copy(fp,2573712,32);
break;
case 2:
(S32[(fp+32)>>2]=2573744);
(U16[(fp+36)>>1]=12288);
(U16[(fp+38)>>1]=U16[(data$2+8)>>1]);
f_LoadCompressedSpriteSheet((fp+32));
f_LoadPalette(2581936,480,32);
copy(fp,2573680,32);
break;
case 3:
(S32[(fp+32)>>2]=2581968);
(U16[(fp+36)>>1]=12288);
(U16[(fp+38)>>1]=U16[(data$2+8)>>1]);
f_LoadCompressedSpriteSheet((fp+32));
f_LoadPalette(2590160,480,32);
copy(fp,2573680,32);
break;}
(U16[fp>>1]=U16[(data$2+8)>>1]);
(U8[(data$2+6)]=(f_CreateSprite(fp,(x$3<<16>>16),((y$4+38|0)<<16>>16),0)&255));
(U8[(Math.imul(U8[(data$2+6)],72)+383125)]=U8[(Math.imul(U8[(data$2+6)],72)+383125)]&-241|(14&15)<<4);
(U8[(Math.imul(U8[(data$2+6)],72)+383187)]=1);}}
SP=fp+40;
}
function f_Task_MovePlayerAndGroundSprites_5(taskId$0){let data$1,$0,$1,$2,$3,$4,$5;
data$1=(Math.imul(taskId$0,40)+389436);
switch(U8[data$1]){case 0:
break;
case 1:
if((S16[(Math.imul(U8[(data$1+1)],72)+383152)>>1]!==208)){{($0=Math.imul(U8[(data$1+1)],72),S16[($0+383152)>>1]=((S16[($0+383152)>>1]-1|0)<<16>>16));
($1=Math.imul(U8[(data$1+6)],72),S16[($1+383152)>>1]=((S16[($1+383152)>>1]-1|0)<<16>>16));}}else {{(U8[data$1]=0);}}
break;
case 2:
if((U8[(S32[99377]+29)]&1)){{if((S16[(Math.imul(U8[(data$1+1)],72)+383154)>>1]!==80)){{($2=Math.imul(U8[(data$1+1)],72),S16[($2+383154)>>1]=((S16[($2+383154)>>1]-1|0)<<16>>16));
($3=Math.imul(U8[(data$1+6)],72),S16[($3+383154)>>1]=((S16[($3+383154)>>1]-1|0)<<16>>16));}}else {{(U8[data$1]=0);}}}}
break;
case 3:
if((U8[S32[99377]]===15)){{($4=Math.imul(U8[(data$1+1)],72),S16[($4+383152)>>1]=((S16[($4+383152)>>1]-1|0)<<16>>16));
($5=Math.imul(U8[(data$1+6)],72),S16[($5+383152)>>1]=((S16[($5+383152)>>1]-1|0)<<16>>16));}}
break;}
}
function f_Menu_LoadStdPalAt(offset$0){
(U16[(((offset$0+1|0)<<1)+380976)>>1]=(U16[(((offset$0+1|0)<<1)+382000)>>1]=32767));
}
function f_CreateCreditsWindow_5(){
(U8[(S32[99377]+10)]=(f_AddWindow(2590292)&255));
f_FillWindowPixelBuffer(U8[(S32[99377]+10)],0);
f_PutWindowTilemap(U8[(S32[99377]+10)]);
f_CopyWindowToVram(U8[(S32[99377]+10)],3);
(U8[(S32[99377]+11)]=1);
}
function f_AddWindow(template$0){let win$1,bgLayer$2,allocatedBaseBlock$3,attrib$4,allocatedTilemapBuffer$5,i$6;
(win$1=0);
for(;(win$1<32);(win$1=(win$1+1>>>0))){{if(((bgLayer$2=U8[(Math.imul(win$1,12)+395060)])===255)){break;}}}
if((win$1===32)){return 255;}
(bgLayer$2=U8[template$0]);
(allocatedBaseBlock$3=0);
if((U32[98671]===1)){{(allocatedBaseBlock$3=f_BgTileAllocOpUnchecked((bgLayer$2|0),0,Math.imul(U8[(template$0+3)],U8[(template$0+4)]),0));
if((allocatedBaseBlock$3===(-1))){return 255;}}}
if((S32[((bgLayer$2<<2)+395444)>>2]===0)){{(attrib$4=f_GetBgAttribute(bgLayer$2,8));
if((attrib$4!==65535)){{(allocatedTilemapBuffer$5=f_AllocZeroed_(attrib$4,0));
if((allocatedTilemapBuffer$5===0)){return 255;}
(i$6=0);
for(;(i$6<attrib$4);(i$6=(i$6+1|0))){(U8[(allocatedTilemapBuffer$5+i$6)]=0);}
(S32[((bgLayer$2<<2)+395444)>>2]=allocatedTilemapBuffer$5);
f_SetBgTilemapBuffer(bgLayer$2,allocatedTilemapBuffer$5);}}}}
(allocatedTilemapBuffer$5=f_AllocZeroed_((Math.imul(32,Math.imul(U8[(template$0+3)],U8[(template$0+4)]))&65535),0));
if((allocatedTilemapBuffer$5===0)){{if(!!((f_GetNumActiveWindowsOnBg_14(bgLayer$2)===0)&&(S32[((bgLayer$2<<2)+395444)>>2]!==90))){{f_Free(S32[((bgLayer$2<<2)+395444)>>2]);
(S32[((bgLayer$2<<2)+395444)>>2]=allocatedTilemapBuffer$5);}}
return 255;}}
(S32[(Math.imul(win$1,12)+395068)>>2]=allocatedTilemapBuffer$5);
copy((Math.imul(win$1,12)+395060),template$0,8);
if((U32[98671]===1)){{(U16[(Math.imul(win$1,12)+395066)>>1]=(allocatedBaseBlock$3&65535));
f_BgTileAllocOp((bgLayer$2|0),allocatedBaseBlock$3,Math.imul(U8[(Math.imul(win$1,12)+395063)],U8[(Math.imul(win$1,12)+395064)]),1);}}
{const r=win$1;return r;}
}
function f_InitBgDarkenEffect_5(){
f_SetGpuReg(80,206);
f_SetGpuReg(82,1040);
f_SetGpuReg(84,10);
}
function f_SwitchWin1OffWin0On_5(){
f_ClearGpuRegBits(0,16384);
f_SetGpuRegBits(0,8192);
f_SetGpuReg(72,7999);
f_SetGpuReg(74,14);
}
function f_AllocZeroed_(size$0,location$1){let p$2;
p$2=f_AllocZeroedInternal_19(S32[65536],size$0,location$1);
if(!p$2){{H.FatalfCrashScreen((H.__builtin_return_address(0)|0),2097208,0,0,location$1,size$0);}}
{const r=p$2;return r;}
}
function f_VBlankCB_Copyright_1(){
f_LoadOam();
f_ProcessSpriteCopyRequests();
f_TransferPlttBuffer();
}
function f_SeedRng(seed$0){const fp=SP-=16;
f_SFC32_Seed_25(fp,seed$0,1);
(U8[437928]=0);
copy(437932,fp,16);
(U8[437928]=1);
SP=fp+16;
}
function f_SFC32_Seed_25(state$0,seed$1,stream$2){let i$3;
(U32[state$0>>2]=(U32[(state$0+4)>>2]=0));
(U32[(state$0+8)>>2]=seed$1);
(U32[(state$0+12)>>2]=stream$2);
(i$3=0);
for(;(i$3<16);(i$3=(i$3+1>>>0))){{f__SFC32_Next_Stream_25(state$0,stream$2);}}
}
function f__SFC32_Next_Stream_25(state$0,stream$1){let result$2;
result$2=((U32[state$0>>2]+U32[(state$0+4)>>2]>>>0)+U32[(state$0+12)>>2]>>>0);
(U32[(state$0+12)>>2]=(U32[(state$0+12)>>2]+stream$1>>>0));
(U32[state$0>>2]=((U32[(state$0+4)>>2]^(U32[(state$0+4)>>2]>>>9))>>>0));
(U32[(state$0+4)>>2]=(Math.imul(U32[(state$0+8)>>2],9)>>>0));
(U32[(state$0+8)>>2]=(result$2+(((U32[(state$0+8)>>2]<<21>>>0)|(U32[(state$0+8)>>2]>>>11))>>>0)>>>0));
{const r=result$2;return r;}
}
function f_InitHeap(heapStart$0,heapSize$1){
(S32[65536]=heapStart$0);
(U32[109487]=heapSize$1);
f_PutFirstMemBlockHeader(heapStart$0,heapSize$1);
}
function f_PutFirstMemBlockHeader(block$0,size$1){
f_PutMemBlockHeader(block$0,block$0,block$0,(size$1-16>>>0));
}
function f_InitGpuRegManager(){let i$0;
(i$0=0);
for(;(i$0<96);(i$0=(i$0+1|0))){{(U8[(i$0+264880)]=0);
(U8[(i$0+264784)]=255);}}
(U8[264780]=0);
(U8[437952]=0);
(U16[218978]=0);
}
function f_IntrDummy_22(){

}
function f_VBlankIntr_22(){let $0;
if((U8[0]!==0)){H.RfuVSync();}else {if((U8[437960]===0)){H.LinkVSync();}}
(U32[65545]=(U32[65545]+1>>>0));
if(!!(S32[0]&&(U32[S32[0]>>2]<4294967295))){($0=S32[0],U32[$0>>2]=(U32[$0>>2]+1>>>0));}
if(S32[65540]){F[S32[65540]]();}
(U32[65546]=(U32[65546]+1>>>0));
f_CopyBufferedValuesToGpuRegs();
f_ProcessDma3Requests();
(S8[437964]=(U8[4]<<24>>24));
H.m4aSoundMain();
H.TryReceiveLinkBattleData();
if(!!(!(U8[0])&&!!(!((U8[263229]>>>1&1))||!(f_HasAnyBattleFlags(20906242))))){f_AdvanceRandom();}
H.UpdateWirelessStatusIndicatorSprite();
(U16[25182204]=((U16[25182204]|1)&65535));
(U16[131088]=((U16[131088]|1)&65535));
}
function f_AdvanceRandom(){
if((U8[437928]===1)){f_Random32();}
}
function f_Random32(){

}
function f_HasAnyBattleFlags(flags$0){
{const r=((((U32[0]&flags$0)>>>0)!==0)?1:0);return r;}
}
function f_HBlankIntr_22(){
if(S32[65541]){F[S32[65541]]();}
(U16[25182204]=((U16[25182204]|2)&65535));
(U16[131088]=((U16[131088]|2)&65535));
}
function f_SerialIntr_22(){
if(S32[65543]){F[S32[65543]]();}
(U16[25182204]=((U16[25182204]|128)&65535));
(U16[131088]=((U16[131088]|128)&65535));
}
function f_VCountIntr_22(){
if(S32[65542]){F[S32[65542]]();}
H.m4aSoundVSync();
(U16[25182204]=((U16[25182204]|4)&65535));
(U16[131088]=((U16[131088]|4)&65535));
}
const F=[null,f_CB2_Copyright_1,f_CB2_InitTitleScreenFrlg,f_Task_TitleScreenMain_4,f_Task_TitleScreenTimer_4,f_VBlankCB_4,f_CB2_TitleScreenRun_4,f_ContinueAffineAnim,f_BeginAffineAnim,f_AffineAnimCmd_loop,f_AffineAnimCmd_jump,f_AffineAnimCmd_end,f_AffineAnimCmd_frame,f_ContinueAnim,f_BeginAnim,f_AnimCmd_loop,f_AnimCmd_jump,f_AnimCmd_end,f_AnimCmd_frame,f_SetTitleScreenScene_Init_4,f_SetTitleScreenScene_FlashSprite_4,f_SetTitleScreenScene_FadeIn_4,f_SetTitleScreenScene_Run_4,f_SetTitleScreenScene_Restart_4,f_SetTitleScreenScene_Cry_4,f_CB2_InitMainMenu,f_CB2_Done_1,f_Task_TitleScreen_BlinkPressStart_4,f_CB2_InitCopyrightScreenAfterTitleScreen,f_Task_FlameSpawner_4,f_CB2_FadeOutTransitionToSaveClearScreen_4,f_CB2_FadeOutTransitionToResetRtcScreen_4,f_CB2_FadeOutTransitionToBerryFix_4,f_CB2_InitBerryFixProgram,f_CB2_InitResetRtcScreen,f_CB2_InitClearSaveDataScreen,f_SpriteCallback_Slash_4,f_SpriteCallbackDummy,f_SpriteCallback_TitleScreenFlame_4,f_Task_TitleScreen_SlideWin0_4,f_Task_BlendPalettesGradually_12,f_CopyValue16Bit_18,f_CopyValue32Bit_18,H.CB2_Overworld,f_TaskDummy,f_VBlankCB_Copyright_3,f_SerialCB_CopyrightScreen_3,f_SerialCB,f_CB2_WaitFadeBeforeSetUpIntro_3,f_CB2_ExpansionIntro,f_Task_HandleExpansionIntro,f_CB2_SetUpIntroFrlg,f_CB2_Intro_3,f_VBlankCB_Intro_3,f_IntroCB_Init_3,f_Task_CallIntroCallback_3,f_IntroCB_ExitToTitleScreen_3,f_CB2_InitTitleScreen,f_IntroCB_GF_OpenWindow_3,f_IntroCB_GF_Star_3,f_IntroCB_GF_RevealName_3,f_IntroCB_GF_RevealLogo_3,f_IntroCB_Scene1_3,f_Scene1_Task_AnimateGrass_3,f_Scene1_Task_BgZoom_3,f_IntroCB_Scene2_3,f_Scene2_Task_PanForest_3,f_Scene2_Task_PanMons_3,f_IntroCB_Scene3_Entrance_3,f_Scene3_Task_GengarBounce_3,f_Scene3_Task_GengarEnter_3,f_IntroCB_Scene3_Fight_3,f_SpriteCB_Idle_3,f_SpriteCB_NidorinoAttack_3,f_SpriteCB_NidorinoHop_3,f_SpriteCB_NidorinoRecoil_3,f_SpriteCB_RecoilDust_3,f_Scene3_Task_GengarAttack_3,f_SpriteCB_GengarSwipe_3,f_SpriteCB_NidorinoCry_3,f_Scene3_SpriteCB_NidorinoEnter_3,f_SpriteCB_Grass_3,f_Scene3_Task_BgScroll_3,f_Task_SmoothBlendLayers_23,f_GFScene_Task_NameSparklesBig_3,f_SpriteCB_SparklesBig_3,f_GFScene_Task_NameSparklesSmall_3,f_SpriteCB_SparklesSmall_Name_3,f_SpriteCB_SparklesSmall_Star_3,f_SpriteCB_Star_3,f_DummyWindowBgTilemap_14,f_VBlankCB_Copyright_1,f_CB2_Credits_5,f_VBlankCB_5,f_task_free_buf_after_copying_tile_data_to_vram,f_CameraCB_Pan_1,f_VBlankCB_Map_1,f_CameraPanningCB_PanAhead_9,f_InitTilesetAnim_CeladonCity,f_TilesetAnim_CeladonCity_7,f_InitTilesetAnim_General_Frlg,f_TilesetAnim_General_Frlg_7,f_Task_MovePlayerAndGroundSprites_5,f_VCountIntr_22,f_SerialIntr_22,H.Timer3Intr,f_HBlankIntr_22,f_VBlankIntr_22,f_IntrDummy_22];
return {HostScreen:f_HostScreen,HostFrame:f_HostFrame,Alloc_:f_Alloc_,call:(i,...a)=>F[i](...a),reset:()=>{SP=262128;}};