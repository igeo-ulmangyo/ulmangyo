#!/bin/bash
# 진단용 (12/30): 크래시한 장면 필터를 하나씩 떼어 어느 필터가 SIGSEGV 를 내는지
cd data/shorts/diag-0 || exit 1
T() { name=$1; shift; ffmpeg -y -hide_banner -loglevel error "$@" -t 1 -f null - >/dev/null 2>&1; echo "RESULT $name exit=$?"; }
BG=(-f lavfi -i color=c=0xffedd5:s=1080x1920:r=30:d=2)
T plain "${BG[@]}" -vf null
T drawtext_static "${BG[@]}" -vf "drawtext=fontfile=font:expansion=none:textfile=t0_1.txt:fontsize=56:fontcolor=0xc2410c:x=(w-text_w)/2:y=1002"
T drawtext_fontsize_expr "${BG[@]}" -vf "drawtext=fontfile=font:expansion=none:textfile=t0_0.txt:fontsize='150*if(lt(t,0.25),0.4+2.88*t,1)':fontcolor=0xdc2626:x=(w-text_w)/2:y=770"
T drawtext_y_expr "${BG[@]}" -vf "drawtext=fontfile=font:expansion=none:textfile=t0_1.txt:fontsize=56:fontcolor=0xc2410c:x=(w-text_w)/2:y='1002+50*max(0,1-t/0.25)'"
T drawtext_alpha_expr "${BG[@]}" -vf "drawtext=fontfile=font:expansion=none:textfile=t0_1.txt:fontsize=56:fontcolor=0xc2410c:x=(w-text_w)/2:y=1002:alpha='min(1,t/0.25)'"
T drawtext_pop_full "${BG[@]}" -vf "drawtext=fontfile=font:expansion=none:textfile=t0_0.txt:fontsize='150*if(lt(t,0.25),0.4+2.88*t,max(1,1.12-0.8*(t-0.25)))':fontcolor=0xdc2626:x=(w-text_w)/2:y='770+(150-150*if(lt(t,0.25),0.4+2.88*t,max(1,1.12-0.8*(t-0.25))))/2':alpha='min(1,t/0.15)'"
T drawbox "${BG[@]}" -vf "drawbox=x=0:y=0:w=1080:h=12:color=white@0.6:t=fill"
T overlay_eval_frame "${BG[@]}" -i m0.png -filter_complex "[1:v]scale=480:-1[ms];[0:v][ms]overlay=x=(W-w)/2:y='1200+14*sin(2*PI*t*1.4)':eval=frame"
T overlay_progress "${BG[@]}" -filter_complex "color=c=0xdc2626:s=1080x12:r=30:d=2[pb];[0:v][pb]overlay=x='-W+W*(0+t)/36.57':y=0:eval=frame"
T amix "${BG[@]}" -f lavfi -i anullsrc=r=44100:cl=stereo -i fx0.wav -filter_complex "[1:a]apad[av];[av][2:a]amix=inputs=2:duration=shortest:normalize=0[a]" -map 0:v -map "[a]"
